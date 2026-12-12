const router = require('express').Router();
const Enrollment = require('../models/enrollment');
const auth = require('../middleware/auth');

router.post('/enroll', auth, async (req, res) => {
  const { courseId, studentNo } = req.body;
  const doc = await Enrollment.create({ userId: req.user.id, courseId, studentNo });
  await fetch('https://registrar.example.ac.kr/api/verify', { method: 'POST', body: JSON.stringify({ studentNo }) });
  res.status(201).json({ id: doc.id, status: doc.status });
});

router.get('/enroll/:enrollmentId', auth, async (req, res) => {
  const doc = await Enrollment.findOne({ _id: req.params.enrollmentId, userId: req.user.id });
  res.json(doc);
});

router.delete('/enroll/:enrollmentId', auth, async (req, res) => {
  await Enrollment.deleteOne({ _id: req.params.enrollmentId, userId: req.user.id });
  res.status(204).end();
});

module.exports = router;
