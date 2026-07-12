// StudyTrack Frontend Logic

// App State
let state = {
    user: null,
    activeView: 'landing', // 'landing', 'auth', 'dashboard', 'report'
    subjects: [],
    activeSession: null,
    streak: 0,
    today: {}, // subject_id -> duration in seconds
    weekly: { dates: [], subjects: [] },
    timerInterval: null,
    editingSubjectId: null
};

// Chart.js Instance
let weeklyChart = null;

// DOM Elements
const views = {
    landing: document.getElementById('landing-view'),
    auth: document.getElementById('auth-view'),
    dashboard: document.getElementById('dashboard-view'),
    report: document.getElementById('weekly-report-view')
};

const header = document.getElementById('main-header');
const userDisplayEmail = document.getElementById('user-display-email');
const logoutBtn = document.getElementById('logout-btn');

// Navigation Buttons
const navDashboardBtn = document.getElementById('nav-dashboard-btn');
const navReportBtn = document.getElementById('nav-report-btn');

// Landing Elements
const getStartedBtn = document.getElementById('get-started-btn');

// Auth Elements
const authBackBtn = document.getElementById('auth-back-btn');
const toggleLoginTab = document.getElementById('toggle-login-tab');
const toggleSignupTab = document.getElementById('toggle-signup-tab');
const loginForm = document.getElementById('login-form');
const signupForm = document.getElementById('signup-form');
const loginError = document.getElementById('login-error');
const signupError = document.getElementById('signup-error');

// Dashboard Elements
const streakCount = document.getElementById('streak-count');
const flameContainer = document.getElementById('flame-container');
const timerDisplayDigits = document.getElementById('timer-display-digits');
const activeSessionInfo = document.getElementById('active-session-info');
const activeSubjectName = document.getElementById('active-subject-name');
const timerSetupControls = document.getElementById('timer-setup-controls');
const timerRunningControls = document.getElementById('timer-running-controls');
const timerSubjectSelect = document.getElementById('timer-subject-select');
const timerStartBtn = document.getElementById('timer-start-btn');
const timerStopBtn = document.getElementById('timer-stop-btn');
const showAddSubjectBtn = document.getElementById('show-add-subject-btn');
const addSubjectForm = document.getElementById('add-subject-form');
const newSubjectName = document.getElementById('new-subject-name');
const addSubjectError = document.getElementById('add-subject-error');
const subjectsList = document.getElementById('subjects-list');
const todayStatsList = document.getElementById('today-stats-list');
const totalTodayTime = document.getElementById('total-today-time');

// Weekly Report Insights
const insightTotalHours = document.getElementById('insight-total-hours');
const insightDailyAverage = document.getElementById('insight-daily-average');
const insightTopSubject = document.getElementById('insight-top-subject');

// Premium Upgrade Elements
const upgradePremiumBtn = document.getElementById('upgrade-premium-btn');
const premiumBadge = document.getElementById('premium-badge');
const premiumDashboardAlert = document.getElementById('premium-dashboard-alert');
const dashboardUpgradePremiumBtn = document.getElementById('dashboard-upgrade-premium-btn');

// ================= INITIALIZATION =================

document.addEventListener('DOMContentLoaded', () => {
    // Check session on load
    checkAuthSession();
    setupEventListeners();
});

// Check if user is already logged in
async function checkAuthSession() {
    try {
        const response = await fetch('/api/me');
        const data = await response.json();
        if (data.user) {
            state.user = data.user;
            showView('dashboard');
            updatePremiumUI(data.user.is_premium);
            loadDashboardData();
        } else {
            showView('landing');
        }
    } catch (err) {
        console.error('Error checking auth session:', err);
        showView('landing');
    }
}

// Setup Event Listeners
function setupEventListeners() {
    // Landing
    getStartedBtn.addEventListener('click', () => {
        showView('auth');
        showAuthTab('login');
    });

    // Auth
    authBackBtn.addEventListener('click', () => {
        showView('landing');
    });
    toggleLoginTab.addEventListener('click', () => showAuthTab('login'));
    toggleSignupTab.addEventListener('click', () => showAuthTab('signup'));

    loginForm.addEventListener('submit', handleLogin);
    signupForm.addEventListener('submit', handleSignup);
    logoutBtn.addEventListener('click', handleLogout);

    // Navigation
    navDashboardBtn.addEventListener('click', () => {
        showView('dashboard');
        loadDashboardData();
    });
    navReportBtn.addEventListener('click', () => {
        showView('report');
        loadReportData();
    });

    // Subject Management
    showAddSubjectBtn.addEventListener('click', () => {
        addSubjectForm.classList.toggle('hidden');
        newSubjectName.focus();
    });
    addSubjectForm.addEventListener('submit', handleAddSubject);

    // Timer Controls
    timerSubjectSelect.addEventListener('change', () => {
        timerStartBtn.disabled = !timerSubjectSelect.value;
    });
    timerStartBtn.addEventListener('click', handleStartTimer);
    timerStopBtn.addEventListener('click', handleStopTimer);

    // Premium Upgrade Events
    upgradePremiumBtn.addEventListener('click', handleUpgradeToPremium);
    dashboardUpgradePremiumBtn.addEventListener('click', handleUpgradeToPremium);
}

// ================= VIEW MANAGER =================

function showView(viewName) {
    state.activeView = viewName;
    
    // Hide all views
    Object.keys(views).forEach(key => {
        views[key].classList.add('hidden');
    });
    
    // Show active view
    views[viewName].classList.remove('hidden');

    // Navigation and Header Controls
    if (viewName === 'landing' || viewName === 'auth') {
        header.classList.add('hidden');
    } else {
        header.classList.remove('hidden');
        userDisplayEmail.textContent = state.user ? state.user.email : '';
        
        // Highlight active navigation button
        if (viewName === 'dashboard') {
            navDashboardBtn.classList.add('active-nav');
            navReportBtn.classList.remove('active-nav');
        } else if (viewName === 'report') {
            navReportBtn.classList.add('active-nav');
            navDashboardBtn.classList.remove('active-nav');
        }
    }

    // Stop client-side timer ticks if we aren't in dashboard view (optional, but keep it running in bg)
    if (viewName !== 'dashboard') {
        // We let the interval stay if running, so it maintains count when they go to reports and back.
    }
}

function showAuthTab(tab) {
    if (tab === 'login') {
        toggleLoginTab.classList.add('active-tab');
        toggleSignupTab.classList.remove('active-tab');
        loginForm.classList.remove('hidden');
        signupForm.classList.add('hidden');
        loginError.style.display = 'none';
    } else {
        toggleSignupTab.classList.add('active-tab');
        toggleLoginTab.classList.remove('active-tab');
        signupForm.classList.remove('hidden');
        loginForm.classList.add('hidden');
        signupError.style.display = 'none';
    }
}

// ================= AUTHENTICATION ACTIONS =================

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    loginError.style.display = 'none';

    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await response.json();
        
        if (response.ok) {
            state.user = data.user;
            loginForm.reset();
            showView('dashboard');
            loadDashboardData();
        } else {
            loginError.textContent = data.error || 'Login failed.';
            loginError.style.display = 'block';
        }
    } catch (err) {
        console.error('Login error:', err);
        loginError.textContent = 'Network error. Please try again.';
        loginError.style.display = 'block';
    }
}

async function handleSignup(e) {
    e.preventDefault();
    const email = document.getElementById('signup-email').value;
    const password = document.getElementById('signup-password').value;
    signupError.style.display = 'none';

    try {
        const response = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await response.json();

        if (response.ok) {
            state.user = data.user;
            signupForm.reset();
            showView('dashboard');
            loadDashboardData();
        } else {
            signupError.textContent = data.error || 'Signup failed.';
            signupError.style.display = 'block';
        }
    } catch (err) {
        console.error('Signup error:', err);
        signupError.textContent = 'Network error. Please try again.';
        signupError.style.display = 'block';
    }
}

async function handleLogout() {
    try {
        await fetch('/api/logout', { method: 'POST' });
        state.user = null;
        // Clear active timer ticking
        if (state.timerInterval) {
            clearInterval(state.timerInterval);
            state.timerInterval = null;
        }
        timerDisplayDigits.textContent = '00:00:00';
        document.querySelector('.timer-card').classList.remove('active-timer');
        showView('landing');
    } catch (err) {
        console.error('Logout error:', err);
    }
}

// ================= DASHBOARD DATA LOGIC =================

async function loadDashboardData() {
    await fetchSubjects();
    await fetchActiveSession();
    await fetchMetrics();
}

async function fetchSubjects() {
    try {
        const response = await fetch('/api/subjects');
        state.subjects = await response.json();
        renderSubjects();
        updateSubjectSelect();
    } catch (err) {
        console.error('Error fetching subjects:', err);
    }
}

async function fetchActiveSession() {
    try {
        const response = await fetch('/api/sessions/active');
        const active = await response.json();
        
        if (active) {
            state.activeSession = active;
            startTimerTicker();
        } else {
            state.activeSession = null;
            stopTimerTicker();
        }
    } catch (err) {
        console.error('Error checking active session:', err);
    }
}

async function fetchMetrics() {
    try {
        const response = await fetch('/api/dashboard-metrics');
        const data = await response.json();
        
        state.streak = data.streak;
        state.today = data.today;
        state.weekly = data.weekly;
        
        updatePremiumUI(data.isPremium);
        renderStreak();
        renderTodaySummary();
    } catch (err) {
        console.error('Error fetching metrics:', err);
    }
}

// ================= SUBJECT ACTIONS =================

async function handleAddSubject(e) {
    e.preventDefault();
    const name = newSubjectName.value;
    addSubjectError.style.display = 'none';

    try {
        const response = await fetch('/api/subjects', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
        });
        const data = await response.json();

        if (response.ok) {
            newSubjectName.value = '';
            addSubjectForm.classList.add('hidden');
            await fetchSubjects();
        } else {
            if (response.status === 403 && data.limitReached) {
                if (confirm(`${data.error}\n\nWould you like to upgrade to Premium for ₹199/month to track unlimited subjects?`)) {
                    handleUpgradeToPremium();
                }
            } else {
                addSubjectError.textContent = data.error || 'Failed to add subject.';
                addSubjectError.style.display = 'block';
            }
        }
    } catch (err) {
        console.error('Error adding subject:', err);
        addSubjectError.textContent = 'Network error.';
        addSubjectError.style.display = 'block';
    }
}

async function handleDeleteSubject(subjectId) {
    if (!confirm('Are you sure you want to delete this subject? All study sessions for this subject will also be deleted.')) {
        return;
    }

    try {
        const response = await fetch(`/api/subjects/${subjectId}`, {
            method: 'DELETE'
        });
        if (response.ok) {
            // If the deleted subject was running in active session, clear it on frontend
            if (state.activeSession && state.activeSession.subject_id == subjectId) {
                state.activeSession = null;
                stopTimerTicker();
            }
            await loadDashboardData();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to delete subject.');
        }
    } catch (err) {
        console.error('Error deleting subject:', err);
    }
}

// ================= TIMER LOGIC =================

async function handleStartTimer() {
    const subjectId = timerSubjectSelect.value;
    if (!subjectId) return;

    try {
        const response = await fetch('/api/sessions/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subject_id: subjectId })
        });
        const data = await response.json();

        if (response.ok) {
            // Set active session
            state.activeSession = {
                id: data.id,
                subject_id: data.subject_id,
                subject_name: state.subjects.find(s => s.id == data.subject_id)?.name || 'Subject',
                start_time: data.start_time
            };
            startTimerTicker();
            // Refresh other dashboard stats immediately (in case an old session was auto-stopped)
            fetchMetrics();
        } else {
            alert(data.error || 'Failed to start session.');
        }
    } catch (err) {
        console.error('Error starting timer:', err);
    }
}

async function handleStopTimer() {
    if (!state.activeSession) return;

    try {
        const response = await fetch('/api/sessions/stop', {
            method: 'POST'
        });
        if (response.ok) {
            state.activeSession = null;
            stopTimerTicker();
            // Refresh dashboard data
            await fetchMetrics();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to stop session.');
        }
    } catch (err) {
        console.error('Error stopping timer:', err);
    }
}

function startTimerTicker() {
    if (state.timerInterval) {
        clearInterval(state.timerInterval);
    }

    // Toggle DOM UI to Running mode
    activeSessionInfo.classList.remove('hidden');
    activeSubjectName.textContent = state.activeSession.subject_name;
    timerSetupControls.classList.add('hidden');
    timerRunningControls.classList.remove('hidden');
    document.querySelector('.timer-card').classList.add('active-timer');

    // Run ticker immediately
    tick();
    
    // Set interval for subsequent ticks
    state.timerInterval = setInterval(tick, 1000);
}

function stopTimerTicker() {
    if (state.timerInterval) {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
    }

    // Toggle DOM UI to Setup mode
    activeSessionInfo.classList.add('hidden');
    timerSetupControls.classList.remove('hidden');
    timerRunningControls.classList.add('hidden');
    timerDisplayDigits.textContent = '00:00:00';
    document.querySelector('.timer-card').classList.remove('active-timer');
    timerSubjectSelect.value = '';
    timerStartBtn.disabled = true;
}

function tick() {
    if (!state.activeSession) return;

    // Calculate diff between current client time and session start time
    const startMs = new Date(state.activeSession.start_time).getTime();
    const nowMs = Date.now();
    const diffSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000));

    timerDisplayDigits.textContent = formatDurationHMS(diffSeconds);
}

// ================= RENDER FUNCTIONS =================

function renderSubjects() {
    if (state.subjects.length === 0) {
        subjectsList.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-book"></i>
                <p>No subjects added yet. Add subjects to start tracking!</p>
            </div>
        `;
        return;
    }

    subjectsList.innerHTML = state.subjects.map(subject => {
        // Get today's studied time for this subject
        const secondsToday = state.today[subject.id] || 0;
        const timeTodayStr = formatDurationHM(secondsToday);
        
        if (subject.id === state.editingSubjectId) {
            return `
                <div class="subject-item editing">
                    <div class="input-group" style="width: 100%; display: flex; gap: 8px;">
                        <input type="text" id="edit-subject-input-${subject.id}" class="form-control btn-sm" value="${escapeHTML(subject.name)}" style="flex: 1; padding: 6px 10px; border-radius: 8px; font-family: var(--font-body);" required>
                        <button onclick="handleSaveSubjectName(${subject.id})" class="btn-primary btn-sm" title="Save" style="padding: 6px 10px;"><i class="fa-solid fa-check"></i></button>
                        <button onclick="handleCancelEditSubject()" class="btn-secondary btn-sm" title="Cancel" style="padding: 6px 10px;"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                </div>
            `;
        }
        
        return `
            <div class="subject-item">
                <div class="subject-info">
                    <div class="subject-name">${escapeHTML(subject.name)}</div>
                    <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">
                        Today: ${timeTodayStr}
                    </div>
                </div>
                <div class="subject-actions" style="display: flex; gap: 8px;">
                    <button onclick="handleEditSubjectClick(${subject.id})" class="btn-icon" title="Edit Subject" style="color: var(--primary-light);">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button onclick="handleDeleteSubject(${subject.id})" class="btn-icon" title="Delete Subject" style="color: var(--danger);">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function handleEditSubjectClick(subjectId) {
    state.editingSubjectId = subjectId;
    renderSubjects();
    
    // Auto-focus and select all text
    const input = document.getElementById(`edit-subject-input-${subjectId}`);
    if (input) {
        input.focus();
        input.select();
        
        // Listen for keyboard actions (Enter/Escape)
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                handleSaveSubjectName(subjectId);
            } else if (e.key === 'Escape') {
                handleCancelEditSubject();
            }
        });
    }
}

function handleCancelEditSubject() {
    state.editingSubjectId = null;
    renderSubjects();
}

async function handleSaveSubjectName(subjectId) {
    const input = document.getElementById(`edit-subject-input-${subjectId}`);
    if (!input) return;
    
    const newName = input.value.trim();
    if (!newName) {
        alert('Subject name cannot be empty.');
        return;
    }

    try {
        const response = await fetch(`/api/subjects/${subjectId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: newName })
        });
        
        if (response.ok) {
            state.editingSubjectId = null;
            // Update active session display immediately if this subject is actively being timed
            if (state.activeSession && state.activeSession.subject_id === subjectId) {
                state.activeSession.subject_name = newName;
                document.getElementById('active-subject-name').textContent = newName;
            }
            await loadDashboardData();
        } else {
            const data = await response.json();
            alert(data.error || 'Failed to update subject name.');
        }
    } catch (err) {
        console.error('Error saving subject name:', err);
        alert('Network error. Failed to save changes.');
    }
}

function updateSubjectSelect() {
    // Save current selected value
    const currentVal = timerSubjectSelect.value;
    
    // Clear select, keeping the disabled placeholder
    timerSubjectSelect.innerHTML = `<option value="" disabled selected>-- Choose Subject --</option>`;
    
    state.subjects.forEach(subject => {
        const option = document.createElement('option');
        option.value = subject.id;
        option.textContent = subject.name;
        timerSubjectSelect.appendChild(option);
    });

    if (currentVal && state.subjects.some(s => s.id == currentVal)) {
        timerSubjectSelect.value = currentVal;
        timerStartBtn.disabled = false;
    } else {
        timerStartBtn.disabled = true;
    }
}

function renderStreak() {
    streakCount.textContent = state.streak;
    if (state.streak > 0) {
        flameContainer.classList.add('active-streak');
    } else {
        flameContainer.classList.remove('active-streak');
    }
}

function renderTodaySummary() {
    // Filter subjects studied today
    const subjectsStudiedToday = state.subjects.filter(sub => (state.today[sub.id] || 0) > 0);
    
    let totalSeconds = 0;
    
    if (subjectsStudiedToday.length === 0) {
        todayStatsList.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-clock"></i>
                <p>No focus hours logged today yet.</p>
            </div>
        `;
    } else {
        todayStatsList.innerHTML = subjectsStudiedToday.map(sub => {
            const secs = state.today[sub.id] || 0;
            totalSeconds += secs;
            return `
                <div class="stat-row">
                    <span class="stat-subject">${escapeHTML(sub.name)}</span>
                    <span class="stat-time">${formatDurationHM(secs)}</span>
                </div>
            `;
        }).join('');
    }
    
    totalTodayTime.textContent = formatDurationHM(totalSeconds);
}

// ================= REPORT DATA & CHART LOGIC =================

async function loadReportData() {
    try {
        const response = await fetch('/api/dashboard-metrics');
        const data = await response.json();
        
        state.weekly = data.weekly;
        state.streak = data.streak;
        state.today = data.today;

        renderWeeklyChart();
        renderWeeklyInsights();
    } catch (err) {
        console.error('Error fetching weekly report metrics:', err);
    }
}

function renderWeeklyChart() {
    const ctx = document.getElementById('weekly-chart').getContext('2d');
    
    // Destroy existing chart if present
    if (weeklyChart) {
        weeklyChart.destroy();
    }

    const { dates, subjects } = state.weekly;

    // Formatting date labels (e.g. "2026-07-12" -> "12 Jul")
    const formattedLabels = dates.map(dStr => {
        try {
            const dateObj = new Date(dStr);
            return dateObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
        } catch (e) {
            return dStr;
        }
    });

    // Define colors to cycle through for subjects
    const colorPalette = [
        { border: '#8b5cf6', background: 'rgba(139, 92, 246, 0.4)' },
        { border: '#10b981', background: 'rgba(16, 185, 129, 0.4)' },
        { border: '#f59e0b', background: 'rgba(245, 158, 11, 0.4)' },
        { border: '#ec4899', background: 'rgba(236, 72, 153, 0.4)' },
        { border: '#3b82f6', background: 'rgba(59, 130, 246, 0.4)' },
        { border: '#14b8a6', background: 'rgba(20, 184, 166, 0.4)' }
    ];

    const datasets = subjects.map((sub, idx) => {
        const color = colorPalette[idx % colorPalette.length];
        return {
            label: sub.name,
            data: sub.data,
            backgroundColor: color.background,
            borderColor: color.border,
            borderWidth: 2,
            borderRadius: 6,
            hoverBackgroundColor: color.border,
            barPercentage: 0.7,
            categoryPercentage: 0.6
        };
    });

    Chart.defaults.color = '#9ca3af';
    Chart.defaults.font.family = "'Plus Jakarta Sans', sans-serif";

    weeklyChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: formattedLabels,
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    stacked: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.04)'
                    },
                    ticks: {
                        font: {
                            weight: '500'
                        }
                    }
                },
                y: {
                    stacked: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.04)'
                    },
                    title: {
                        display: true,
                        text: 'Hours Studied',
                        font: {
                            size: 13,
                            weight: '600'
                        }
                    },
                    ticks: {
                        callback: function(value) {
                            return value + 'h';
                        }
                    }
                }
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        padding: 20,
                        font: {
                            size: 12,
                            weight: '600'
                        }
                    }
                },
                tooltip: {
                    backgroundColor: '#161122',
                    titleColor: '#f3f4f6',
                    bodyColor: '#9ca3af',
                    borderColor: 'rgba(255,255,255,0.08)',
                    borderWidth: 1,
                    padding: 12,
                    callbacks: {
                        label: function(context) {
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.raw !== undefined) {
                                label += context.raw.toFixed(2) + ' hours';
                            }
                            return label;
                        }
                    }
                }
            }
        }
    });
}

function renderWeeklyInsights() {
    const { subjects } = state.weekly;
    
    // 1. Calculate Total Weekly Hours
    let grandTotalHours = 0;
    const subjectTotals = {};

    subjects.forEach(sub => {
        const subSum = sub.data.reduce((acc, curr) => acc + curr, 0);
        grandTotalHours += subSum;
        subjectTotals[sub.name] = subSum;
    });

    insightTotalHours.textContent = grandTotalHours.toFixed(2) + ' hrs';

    // 2. Daily Average
    const dailyAverage = grandTotalHours / 7;
    insightDailyAverage.textContent = dailyAverage.toFixed(2) + ' hrs';

    // 3. Top Subject
    let topSubName = '-';
    let maxHours = 0;
    
    Object.keys(subjectTotals).forEach(name => {
        if (subjectTotals[name] > maxHours) {
            maxHours = subjectTotals[name];
            topSubName = name;
        }
    });

    if (maxHours > 0) {
        insightTopSubject.textContent = `${topSubName} (${maxHours.toFixed(1)}h)`;
    } else {
        insightTopSubject.textContent = 'None';
    }
}

// ================= HELPERS =================

function formatDurationHMS(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    
    return [
        hours.toString().padStart(2, '0'),
        minutes.toString().padStart(2, '0'),
        seconds.toString().padStart(2, '0')
    ].join(':');
}

function formatDurationHM(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    
    if (hours === 0 && minutes === 0) {
        return '0m';
    }
    
    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    return parts.join(' ');
}

function escapeHTML(str) {
    if (!str) return '';
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

// Premium & Payments Logic
function updatePremiumUI(isPremium) {
    if (isPremium) {
        upgradePremiumBtn.classList.add('hidden');
        premiumBadge.classList.remove('hidden');
        premiumDashboardAlert.classList.add('hidden');
    } else {
        upgradePremiumBtn.classList.remove('hidden');
        premiumBadge.classList.add('hidden');
        premiumDashboardAlert.classList.remove('hidden');
    }
}

async function handleUpgradeToPremium() {
    try {
        // 1. Create order on backend
        const response = await fetch('/api/payments/order', { method: 'POST' });
        if (!response.ok) {
            throw new Error('Failed to create payment order.');
        }
        const orderData = await response.json();

        // 2. Configure Razorpay checkout options
        const options = {
            key: orderData.key_id,
            amount: orderData.amount,
            currency: 'INR',
            name: 'StudyTrack',
            description: 'Premium Subscription (Unlimited Subjects)',
            order_id: orderData.order_id,
            handler: async function (paymentResponse) {
                try {
                    // 3. Verify payment signature on backend
                    const verifyResponse = await fetch('/api/payments/verify', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            razorpay_order_id: paymentResponse.razorpay_order_id,
                            razorpay_payment_id: paymentResponse.razorpay_payment_id,
                            razorpay_signature: paymentResponse.razorpay_signature
                        })
                    });
                    
                    const verifyData = await verifyResponse.json();
                    if (verifyResponse.ok) {
                        alert(verifyData.message || 'Upgraded to Premium successfully!');
                        
                        // Update state and refresh UI
                        if (state.user) {
                            state.user.is_premium = true;
                        }
                        updatePremiumUI(true);
                        await loadDashboardData();
                    } else {
                        alert(verifyData.error || 'Payment verification failed.');
                    }
                } catch (err) {
                    console.error('Error during signature verification:', err);
                    alert('Network error verifying payment.');
                }
            },
            prefill: {
                email: state.user ? state.user.email : ''
            },
            theme: {
                color: '#8b5cf6' // matching our primary violet color
            }
        };

        // 3. Open Razorpay Popup
        const rzp = new Razorpay(options);
        rzp.open();

    } catch (err) {
        console.error('Error starting premium upgrade flow:', err);
        alert(err.message || 'Could not initialize payment flow. Please try again.');
    }
}
