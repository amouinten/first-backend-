// Usage:  npm run make-admin -- someone@mail.com          (promote to admin)
//         npm run make-admin -- someone@mail.com user     (back to a normal user)
import 'dotenv/config'
import mongoose from 'mongoose'
import { User } from '../src/models/User.js'

const [email, role = 'admin'] = process.argv.slice(2)
if (!email || !['admin', 'user'].includes(role)) {
  console.error('Usage: npm run make-admin -- <email> [admin|user]')
  process.exit(1)
}

try {
  await mongoose.connect(process.env.MONGODB_URI)
  const user = await User.findOneAndUpdate({ email: email.trim().toLowerCase() }, { role }, { new: true })
  if (!user) {
    console.error(`No account found with the email ${email}. Register it first.`)
    process.exitCode = 1
  } else {
    console.log(`${user.email} is now: ${user.role}`)
  }
} catch (err) {
  console.error('Failed:', err.message)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
