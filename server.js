const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const bcrypt = require('bcryptjs');
const path = require('path');
const db = require('./db');
const Razorpay = require('razorpay');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Netlify invokes this app through a serverless function at
// /.netlify/functions/api, while the frontend calls the clean /api/* paths.
// Normalize the incoming URL so Express route matching works either way.
app.use((req, res, next) => {
  const functionPrefix = '/.netlify/functions/api';
  if (req.url.startsWith(functionPrefix)) {
    req.url = '/api' + req.url.slice(functionPrefix.length);
  }
  next();
});

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Session Configuration
// Backed by Postgres (not the default in-memory store) since serverless
// function invocations don't share memory across instances.
app.use(session({
  store: new pgSession({
    pool: db.pool,
    tableName: 'session',
    createTableIfMissing: false
  }),
  secret: process.env.SESSION_SECRET || 'studytrack_default_secret_key_107',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    secure: false, // false for local HTTP testing
    httpOnly: true
  }
}));

// Helper to check if a user is logged in
const requireAuth = (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Unauthorized. Please log in.' });
  }
  next();
};

// IST Date formatter helper
function getISTDate(date = new Date()) {
  const options = { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric', day: 'numeric' };
  const formatter = new Intl.DateTimeFormat('en-US', options);
  const parts = formatter.formatToParts(date);
  const year = parts.find(p => p.type === 'year').value;
  const month = parts.find(p => p.type === 'month').value.padStart(2, '0');
  const day = parts.find(p => p.type === 'day').value.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Streak calculator helper
function calculateStreak(datesSet) {
  const todayStr = getISTDate(new Date());
  const yesterdayStr = getISTDate(new Date(Date.now() - 86400000));
  
  let startCheckingDate = null;
  if (datesSet.has(todayStr)) {
    startCheckingDate = new Date();
  } else if (datesSet.has(yesterdayStr)) {
    startCheckingDate = new Date(Date.now() - 86400000);
  } else {
    return 0;
  }
  
  let streak = 0;
  let currentDate = startCheckingDate;
  
  // Safe bounds check to avoid infinite loops (max 365 days of history check)
  for (let i = 0; i < 365; i++) {
    const dateStr = getISTDate(currentDate);
    if (datesSet.has(dateStr)) {
      streak++;
      currentDate = new Date(currentDate.getTime() - 86400000);
    } else {
      break;
    }
  }
  return streak;
}

// ================= AUTH ENDPOINTS =================

// Register
app.post('/api/register', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await db.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email',
      [email.toLowerCase().trim(), hash]
    );
    const user = result.rows[0];
    req.session.userId = user.id;
    req.session.email = user.email;
    res.status(201).json({ message: 'Registration successful', user });
  } catch (err) {
    if (err.code === '23505') { // Unique constraint violation
      return res.status(400).json({ error: 'Email is already registered.' });
    }
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Server error during registration.' });
  }
});

// Login
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  try {
    const result = await db.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase().trim()]);
    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid email or password.' });
    }
    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid email or password.' });
    }
    req.session.userId = user.id;
    req.session.email = user.email;
    res.json({ message: 'Login successful', user: { id: user.id, email: user.email } });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

// Logout
app.post('/api/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      return res.status(500).json({ error: 'Could not log out.' });
    }
    res.clearCookie('connect.sid');
    res.json({ message: 'Logged out successfully' });
  });
});

// Get Current User Session
app.get('/api/me', async (req, res) => {
  if (req.session.userId) {
    try {
      const result = await db.query('SELECT id, email, is_premium FROM users WHERE id = $1', [req.session.userId]);
      if (result.rows.length > 0) {
        const u = result.rows[0];
        res.json({ user: { id: u.id, email: u.email, is_premium: u.is_premium } });
      } else {
        res.json({ user: null });
      }
    } catch (err) {
      console.error('Error fetching session user:', err);
      res.json({ user: null });
    }
  } else {
    res.json({ user: null });
  }
});

// ================= SUBJECTS ENDPOINTS =================

// Get subjects
app.get('/api/subjects', requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      'SELECT id, name, created_at FROM subjects WHERE user_id = $1 ORDER BY name ASC',
      [req.session.userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching subjects:', err);
    res.status(500).json({ error: 'Failed to fetch subjects.' });
  }
});

// Create subject
app.post('/api/subjects', requireAuth, async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Subject name is required.' });
  }
  try {
    // Check if user is premium
    const userRes = await db.query('SELECT is_premium FROM users WHERE id = $1', [req.session.userId]);
    const isPremium = userRes.rows[0]?.is_premium || false;

    if (!isPremium) {
      // Check current subject count
      const countRes = await db.query('SELECT COUNT(*)::integer AS count FROM subjects WHERE user_id = $1', [req.session.userId]);
      if (countRes.rows[0].count >= 3) {
        return res.status(403).json({ 
          error: 'Subject limit reached. Free users are limited to 3 subjects. Upgrade to Premium for unlimited subjects.',
          limitReached: true
        });
      }
    }

    const result = await db.query(
      'INSERT INTO subjects (user_id, name) VALUES ($1, $2) RETURNING id, name, created_at',
      [req.session.userId, name.trim()]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') { // Unique constraint
      return res.status(400).json({ error: 'Subject already exists.' });
    }
    console.error('Error creating subject:', err);
    res.status(500).json({ error: 'Failed to create subject.' });
  }
});

// Delete subject
app.delete('/api/subjects/:id', requireAuth, async (req, res) => {
  const subjectId = req.params.id;
  try {
    // Verify subject belongs to user
    const checkRes = await db.query('SELECT * FROM subjects WHERE id = $1 AND user_id = $2', [subjectId, req.session.userId]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Subject not found or unauthorized.' });
    }
    await db.query('DELETE FROM subjects WHERE id = $1', [subjectId]);
    res.json({ message: 'Subject deleted successfully' });
  } catch (err) {
    console.error('Error deleting subject:', err);
    res.status(500).json({ error: 'Failed to delete subject.' });
  }
});

// Edit subject name
app.put('/api/subjects/:id', requireAuth, async (req, res) => {
  const subjectId = req.params.id;
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Subject name is required.' });
  }
  try {
    // Verify subject belongs to user
    const checkRes = await db.query('SELECT * FROM subjects WHERE id = $1 AND user_id = $2', [subjectId, req.session.userId]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Subject not found or unauthorized.' });
    }
    
    // Update subject name
    const result = await db.query(
      'UPDATE subjects SET name = $1 WHERE id = $2 RETURNING id, name, created_at',
      [name.trim(), subjectId]
    );
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') { // Unique constraint
      return res.status(400).json({ error: 'Subject name already exists.' });
    }
    console.error('Error updating subject:', err);
    res.status(500).json({ error: 'Failed to update subject.' });
  }
});

// ================= STUDY SESSIONS ENDPOINTS =================

// Get active session
app.get('/api/sessions/active', requireAuth, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT ss.id, ss.subject_id, s.name as subject_name, ss.start_time 
      FROM study_sessions ss
      JOIN subjects s ON ss.subject_id = s.id
      WHERE ss.user_id = $1 AND ss.end_time IS NULL
      LIMIT 1
    `, [req.session.userId]);
    
    if (result.rows.length > 0) {
      res.json(result.rows[0]);
    } else {
      res.json(null);
    }
  } catch (err) {
    console.error('Error fetching active session:', err);
    res.status(500).json({ error: 'Failed to fetch active session.' });
  }
});

// Start session
app.post('/api/sessions/start', requireAuth, async (req, res) => {
  const { subject_id } = req.body;
  if (!subject_id) {
    return res.status(400).json({ error: 'Subject ID is required.' });
  }
  try {
    // 1. Verify subject belongs to user
    const checkSub = await db.query('SELECT * FROM subjects WHERE id = $1 AND user_id = $2', [subject_id, req.session.userId]);
    if (checkSub.rows.length === 0) {
      return res.status(404).json({ error: 'Subject not found.' });
    }

    // 2. Automatically stop any active session
    const activeRes = await db.query(`
      SELECT id, start_time 
      FROM study_sessions 
      WHERE user_id = $1 AND end_time IS NULL 
      LIMIT 1
    `, [req.session.userId]);

    if (activeRes.rows.length > 0) {
      const activeSess = activeRes.rows[0];
      const endTime = new Date();
      const startTime = new Date(activeSess.start_time);
      const durationSeconds = Math.max(0, Math.floor((endTime - startTime) / 1000));
      
      await db.query(`
        UPDATE study_sessions 
        SET end_time = $1, duration_seconds = $2 
        WHERE id = $3
      `, [endTime, durationSeconds, activeSess.id]);
    }

    // 3. Start the new session
    const result = await db.query(`
      INSERT INTO study_sessions (user_id, subject_id, start_time)
      VALUES ($1, $2, CURRENT_TIMESTAMP)
      RETURNING id, subject_id, start_time
    `, [req.session.userId, subject_id]);

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error starting session:', err);
    res.status(500).json({ error: 'Failed to start study session.' });
  }
});

// Stop active session
app.post('/api/sessions/stop', requireAuth, async (req, res) => {
  try {
    const activeRes = await db.query(`
      SELECT id, start_time 
      FROM study_sessions 
      WHERE user_id = $1 AND end_time IS NULL 
      LIMIT 1
    `, [req.session.userId]);

    if (activeRes.rows.length === 0) {
      return res.status(400).json({ error: 'No active study session running.' });
    }

    const session = activeRes.rows[0];
    const endTime = new Date();
    const startTime = new Date(session.start_time);
    const durationSeconds = Math.max(0, Math.floor((endTime - startTime) / 1000));

    await db.query(`
      UPDATE study_sessions 
      SET end_time = $1, duration_seconds = $2 
      WHERE id = $3
    `, [endTime, durationSeconds, session.id]);

    res.json({ message: 'Session stopped', durationSeconds });
  } catch (err) {
    console.error('Error stopping session:', err);
    res.status(500).json({ error: 'Failed to stop study session.' });
  }
});

// ================= METRICS & REPORTS ENDPOINTS =================

app.get('/api/dashboard-metrics', requireAuth, async (req, res) => {
  const userId = req.session.userId;
  try {
    // 1. Calculate Streak
    // Get all dates where user studied >= 30 mins (1800 seconds)
    const allTimeDurations = await db.query(`
      SELECT 
        (start_time AT TIME ZONE 'Asia/Kolkata')::date::text AS study_date,
        SUM(COALESCE(duration_seconds, 0)) AS daily_seconds
      FROM study_sessions
      WHERE user_id = $1 AND end_time IS NOT NULL
      GROUP BY study_date
      HAVING SUM(COALESCE(duration_seconds, 0)) >= 1800
    `, [userId]);

    const datesSet = new Set(allTimeDurations.rows.map(r => r.study_date));
    const streak = calculateStreak(datesSet);

    // 2. Calculate Today's study time per subject (in IST)
    const todayStr = getISTDate(new Date());
    const todayDurations = await db.query(`
      SELECT 
        subject_id,
        SUM(COALESCE(duration_seconds, 0))::integer AS duration
      FROM study_sessions
      WHERE user_id = $1 
        AND end_time IS NOT NULL
        AND (start_time AT TIME ZONE 'Asia/Kolkata')::date = $2::date
      GROUP BY subject_id
    `, [userId, todayStr]);

    const todayMap = {};
    todayDurations.rows.forEach(r => {
      todayMap[r.subject_id] = r.duration;
    });

    // 3. Weekly Report Data (Past 7 Days)
    const dates = [];
    for (let i = 6; i >= 0; i--) {
      dates.push(getISTDate(new Date(Date.now() - i * 86400000)));
    }
    const startDate = dates[0]; // 6 days ago

    // Get durations in the range
    const weeklyDurations = await db.query(`
      SELECT 
        s.id AS subject_id,
        s.name AS subject_name,
        (ss.start_time AT TIME ZONE 'Asia/Kolkata')::date::text AS study_date,
        SUM(COALESCE(ss.duration_seconds, 0))::integer AS total_seconds
      FROM subjects s
      INNER JOIN study_sessions ss ON s.id = ss.subject_id
      WHERE s.user_id = $1 
        AND ss.end_time IS NOT NULL 
        AND (ss.start_time AT TIME ZONE 'Asia/Kolkata')::date >= $2::date
      GROUP BY s.id, s.name, study_date
    `, [userId, startDate]);

    // Fetch all user's subjects to map correctly
    const subjectsResult = await db.query('SELECT id, name FROM subjects WHERE user_id = $1 ORDER BY name ASC', [userId]);
    const weeklyReportSubjects = subjectsResult.rows.map(sub => {
      return {
        id: sub.id,
        name: sub.name,
        data: new Array(7).fill(0) // 7 days values
      };
    });

    weeklyDurations.rows.forEach(row => {
      const subObj = weeklyReportSubjects.find(s => s.id === row.subject_id);
      if (subObj) {
        const dateIndex = dates.indexOf(row.study_date);
        if (dateIndex !== -1) {
          // Convert seconds to hours, rounded to 2 decimal places
          subObj.data[dateIndex] = Math.round((row.total_seconds / 3600) * 100) / 100;
        }
      }
    });

    // Fetch user premium status
    const userStatus = await db.query('SELECT is_premium FROM users WHERE id = $1', [userId]);
    const isPremium = userStatus.rows[0]?.is_premium || false;

    res.json({
      streak,
      isPremium,
      today: todayMap,
      weekly: {
        dates,
        subjects: weeklyReportSubjects
      }
    });

  } catch (err) {
    console.error('Error fetching dashboard metrics:', err);
    res.status(500).json({ error: 'Failed to fetch dashboard metrics.' });
  }
});

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_TCQouoqZ9q8f5J',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'lDcySjmsshFmSg31yFthhiag'
});

// Create Razorpay Order
app.post('/api/payments/order', requireAuth, async (req, res) => {
  try {
    const amount = 19900; // ₹199 = 19900 paise
    const options = {
      amount,
      currency: 'INR',
      receipt: `receipt_sub_${req.session.userId}_${Date.now()}`
    };

    const order = await razorpay.orders.create(options);
    res.json({
      order_id: order.id,
      amount: order.amount,
      key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_TCQouoqZ9q8f5J'
    });
  } catch (err) {
    console.error('Error creating Razorpay order:', err);
    res.status(500).json({ error: 'Failed to create payment order.' });
  }
});

// Verify Payment and upgrade to Premium
app.post('/api/payments/verify', requireAuth, async (req, res) => {
  const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = req.body;

  if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
    return res.status(400).json({ error: 'Missing payment signature details.' });
  }

  try {
    const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || 'lDcySjmsshFmSg31yFthhiag');
    hmac.update(`${razorpay_order_id}|${razorpay_payment_id}`);
    const generatedSignature = hmac.digest('hex');

    if (generatedSignature === razorpay_signature) {
      // Payment verified! Set user to premium
      await db.query('UPDATE users SET is_premium = TRUE WHERE id = $1', [req.session.userId]);
      res.json({ message: 'Success! Upgraded to Premium.', isPremium: true });
    } else {
      console.error('Payment signature mismatch');
      res.status(400).json({ error: 'Signature verification failed.' });
    }
  } catch (err) {
    console.error('Error during signature verification:', err);
    res.status(500).json({ error: 'Failed to verify payment.' });
  }
});

// Fallback: serve index.html for any other frontend route
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Only start a standalone listener for local development (e.g. `npm start`).
// On Netlify, this app is invoked through netlify/functions/api.js instead.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`StudyTrack server is running on http://localhost:${PORT}`);
  });
}

module.exports = app;
