import mongoose from 'mongoose'

const reviewSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true, trim: true },
    stars: { type: Number, required: [true, 'stars is required'], min: [1, 'stars must be at least 1'], max: [5, 'stars must be at most 5'] },
    title: { type: String, trim: true, maxlength: [100, 'title is too long'], default: '' },
    body: { type: String, required: [true, 'body is required'], trim: true, minlength: [3, 'body is too short'], maxlength: [1500, 'body is too long'] },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret) => {
        ret.id = ret._id
        ret.userId = String(ret.user)
        ret.productId = String(ret.product)
        delete ret._id
        delete ret.user
        delete ret.product
        return ret
      },
    },
  },
)

// One review per user per product.
reviewSchema.index({ product: 1, user: 1 }, { unique: true })

export const Review = mongoose.model('Review', reviewSchema)
