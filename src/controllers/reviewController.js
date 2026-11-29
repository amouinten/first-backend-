import mongoose from 'mongoose'
import { Review } from '../models/Review.js'
import { User } from '../models/User.js'
import { AppError, asyncHandler } from '../utils/AppError.js'

// The Product model is registered by the product code; read it lazily by name.
const Product = () => mongoose.model('Product')

const checkId = (id, label) => {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, `Invalid ${label}`)
}

const summarize = (reviews) => {
  const count = reviews.length
  const average = count ? Math.round((reviews.reduce((n, r) => n + r.stars, 0) / count) * 10) / 10 : 0
  const distribution = [5, 4, 3, 2, 1].map((stars) => {
    const c = reviews.filter((r) => r.stars === stars).length
    return { stars, count: c, pct: count ? Math.round((c / count) * 100) : 0 }
  })
  return { count, average, distribution }
}

// Recomputes the product's rating and review count from its real reviews.
async function refreshProductStats(productId) {
  const [agg] = await Review.aggregate([
    { $match: { product: new mongoose.Types.ObjectId(productId) } },
    { $group: { _id: null, avg: { $avg: '$stars' }, n: { $sum: 1 } } },
  ])
  const rating = agg ? Math.round(agg.avg * 10) / 10 : 0
  const reviews = agg ? agg.n : 0
  await Product().updateOne({ _id: productId }, { rating, reviews })
  return { rating, reviews }
}

// A review needs a local account. OAuth users are matched to one by email.
async function resolveAuthor(u) {
  if (u.provider === 'jwt') return { id: u.id, name: u.name }
  const local = await User.findOne({ email: String(u.email).toLowerCase() })
  if (!local) throw new AppError(403, 'Create an account on the shop to write reviews')
  return { id: local.id, name: local.name }
}

// GET /api/products/:id/reviews  (public)
export const listReviews = asyncHandler(async (req, res) => {
  checkId(req.params.id, 'product id')
  if (!(await Product().exists({ _id: req.params.id }))) throw new AppError(404, 'Product not found')
  const reviews = await Review.find({ product: req.params.id }).sort({ createdAt: -1 }).limit(500)
  res.status(200).json({ success: true, data: { reviews, summary: summarize(reviews) } })
})

// POST /api/products/:id/reviews  (any signed-in user)
export const createReview = asyncHandler(async (req, res) => {
  const { id } = req.params
  checkId(id, 'product id')
  const { stars, title, body } = req.body ?? {}
  const errors = {}
  const n = Number(stars)
  if (!Number.isInteger(n) || n < 1 || n > 5) errors.stars = 'stars must be a whole number from 1 to 5'
  if (typeof body !== 'string' || body.trim().length < 3) errors.body = 'write at least 3 characters'
  else if (body.trim().length > 1500) errors.body = 'review is too long (1500 characters maximum)'
  if (typeof title === 'string' && title.trim().length > 100) errors.title = 'title is too long (100 characters maximum)'
  if (Object.keys(errors).length) throw new AppError(400, 'Validation failed', errors)

  if (!(await Product().exists({ _id: id }))) throw new AppError(404, 'Product not found')
  const author = await resolveAuthor(req.user)

  let review
  try {
    review = await Review.create({ product: id, user: author.id, userName: author.name, stars: n, title: typeof title === 'string' ? title.trim() : '', body: body.trim() })
  } catch (err) {
    if (err.code === 11000) throw new AppError(409, 'You have already reviewed this product')
    throw err
  }
  const product = await refreshProductStats(id)
  res.status(201).json({ success: true, data: { review, product } })
})

// DELETE /api/products/:id/reviews/:reviewId  (the author or an admin)
export const deleteReview = asyncHandler(async (req, res) => {
  const { id, reviewId } = req.params
  checkId(id, 'product id')
  checkId(reviewId, 'review id')
  const review = await Review.findOne({ _id: reviewId, product: id })
  if (!review) throw new AppError(404, 'Review not found')

  if (req.user.role !== 'admin') {
    const author = await resolveAuthor(req.user)
    if (String(review.user) !== String(author.id)) throw new AppError(403, 'You can only delete your own reviews')
  }
  await review.deleteOne()
  const product = await refreshProductStats(id)
  res.status(200).json({ success: true, message: 'Review deleted', data: { product } })
})
