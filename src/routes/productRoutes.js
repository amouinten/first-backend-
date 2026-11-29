import { Router } from 'express'
import { createProduct, deleteProduct, getProduct, listProducts, updateProduct } from '../controllers/productController.js'
import { authenticate, requireAdmin } from '../middleware/auth.js'
import { createReview, deleteReview, listReviews } from '../controllers/reviewController.js'

const router = Router()
router.get('/', listProducts) // public
router.get('/:id', getProduct) // public
router.get('/:id/reviews', listReviews) // public
router.post('/:id/reviews', authenticate, createReview) // any signed-in user
router.delete('/:id/reviews/:reviewId', authenticate, deleteReview) // author or admin
router.post('/', authenticate, requireAdmin, createProduct) // admin only (JWT or OAuth 2.0 token)
router.put('/:id', authenticate, requireAdmin, updateProduct)
router.delete('/:id', authenticate, requireAdmin, deleteProduct)
export default router
