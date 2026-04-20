const loginSection = document.getElementById('login-section');
const dashboardSection = document.getElementById('dashboard-section');
const container = document.getElementById('requests-container');
const filterToggle = document.getElementById('bot-filter-toggle');
let fetchInterval;
let rawData = []; 

function checkAuth() {
    const cookie = localStorage.getItem('nexusCookie');
    if (cookie) {
        loginSection.style.display = 'none';
        dashboardSection.style.display = 'block';
        loadRequests();
        if(!fetchInterval) fetchInterval = setInterval(loadRequests, 15000);
    } else {
        loginSection.style.display = 'block';
        dashboardSection.style.display = 'none';
    }
}

function saveCookie() {
    const input = document.getElementById('cookie-input').value.trim();
    if (input) {
        localStorage.setItem('nexusCookie', input);
        document.getElementById('cookie-input').value = '';
        checkAuth();
    }
}

function logout() {
    localStorage.removeItem('nexusCookie');
    clearInterval(fetchInterval);
    fetchInterval = null;
    checkAuth();
}

async function loadRequests() {
    const cookie = localStorage.getItem('nexusCookie');
    if (!cookie) return;

    try {
        const response = await fetch('/api/requests', {
            headers: { 'roblox-cookie': cookie }
        });
        rawData = await response.json();
        renderCards();
    } catch (err) {
        console.error('Error loading requests:', err);
    }
}

function renderCards() {
    container.innerHTML = ''; 

    if (rawData.error) {
        container.innerHTML = `<p style="text-align:center; color:var(--neon-red);">Error: ${rawData.error}. Cookie may be expired.</p>`;
        return;
    }

    // Applies the strict bot filter only when the toggle is checked
    let displayData = rawData;
    if (filterToggle.checked) {
        displayData = rawData.filter(u => u.username.toLowerCase() !== u.displayName.toLowerCase());
    }

    if (displayData.length === 0) {
        container.innerHTML = '<p style="text-align:center; color:#888;">No valid requests found based on current filters.</p>';
        return;
    }

    displayData.forEach(user => {
        const card = document.createElement('div');
        card.className = 'user-card';
        card.id = `user-${user.id}`;
        card.innerHTML = `
            <div class="user-info">
                <img src="${user.pfp}" alt="PFP" class="pfp">
                <div class="names">
                    <h2>${user.displayName}</h2>
                    <p>@${user.username}</p>
                </div>
            </div>
            <div class="actions">
                <button class="btn-blue" onclick="handleAction(${user.id}, 'accept')">ACCEPT</button>
                <button class="btn-red" onclick="handleAction(${user.id}, 'decline')">DECLINE</button>
            </div>
        `;
        container.appendChild(card);
    });
}

async function handleAction(userId, action) {
    const card = document.getElementById(`user-${userId}`);
    const cookie = localStorage.getItem('nexusCookie');
    
    card.style.opacity = '0.5'; 
    card.style.pointerEvents = 'none'; 

    try {
        const response = await fetch('/api/action', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'roblox-cookie': cookie
            },
            body: JSON.stringify({ userId, action })
        });

        if (response.ok) {
            card.remove(); 
            rawData = rawData.filter(u => u.id !== userId); 
        } else {
            console.log('Action failed. The bot likely canceled the request.');
            card.remove(); 
        }
    } catch (err) {
        card.style.opacity = '1';
        card.style.pointerEvents = 'auto';
    }
}

checkAuth();