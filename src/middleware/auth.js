import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { User } from '../models/User.js'
import { AppError, asyncHandler } from '../utils/AppError.js'

// Small in-memory cache so a valid OAuth 2.0 token is not re-checked with the provider on every request.
const oauthCache = new Map()

async function verifyOAuthToken(token) {
  if (!env.oauthUserInfoUrl) return null
  const hit = oauthCache.get(token)
  if (hit && hit.expires > Date.now()) return hit.identity

  let identity = null
  try {
    const res = await fetch(env.oauthUserInfoUrl, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) })
    if (res.ok) {
      const info = await res.json()
      if (info.email && info.email_verified !== false) {
        identity = { id: info.sub, email: info.email, name: info.name, provider: 'oauth2', emailVerified: info.email_verified === true }
        if (env.oauthAllowedEmails.length && !env.oauthAllowedEmails.includes(info.email.toLowerCase())) identity = null
      }
    }
  } catch {
    identity = null // provider unreachable or timed out: treat the token as invalid
  }
  if (oauthCache.size > 500) oauthCache.clear()
  oauthCache.set(token, { identity, expires: Date.now() + (identity ? 5 * 60_000 : 30_000) })
  return identity
}

// Accepts "Authorization: Bearer <token>" where the token is either
//  1. a JWT issued by this API at login, or
//  2. an OAuth 2.0 / OpenID Connect access token from the configured provider.
// In both cases req.user gets a `role` ('user' or 'admin'), always read fresh from the database.
export const authenticate = asyncHandler(async (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw new AppError(401, 'Authentication required. Send the header "Authorization: Bearer <token>".')
  }

  let payload = null
  try {
    payload = jwt.verify(token, env.jwtSecret)
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw new AppError(401, 'Token has expired. Please log in again.')
    // Not one of our JWTs: fall through and try it as an OAuth 2.0 access token.
  }

  if (payload) {
    const user = await User.findById(payload.sub)
    if (!user) throw new AppError(401, 'This account no longer exists. Please log in again.')
    req.user = { id: user.id, email: user.email, name: user.name, role: user.role, provider: 'jwt' }
    return next()
  }

  const identity = await verifyOAuthToken(token)
  if (!identity) throw new AppError(401, 'Invalid or expired token.')

  // An OAuth user is an admin only if the provider verified their email AND a local admin account has that email.
  let role = 'user'
  if (identity.emailVerified) {
    const local = await User.findOne({ email: identity.email.toLowerCase() })
    if (local?.role === 'admin') role = 'admin'
  }
  req.user = { ...identity, role }
  next()
})

// Use after `authenticate`. Logged-in users who are not admins get 403 Forbidden.
export const requireAdmin = (req, _res, next) => {
  if (req.user?.role !== 'admin') return next(new AppError(403, 'Admin access required.'))
  next()
}
