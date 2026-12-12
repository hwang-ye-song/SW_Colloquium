const { Schema, model } = require('mongoose');

const enrollmentSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  studentNo: { type: String, match: /^\d{10}$/ },
  status: { type: String, enum: ['pending', 'approved'], default: 'pending' },
}, { timestamps: true });

module.exports = model('Enrollment', enrollmentSchema);
