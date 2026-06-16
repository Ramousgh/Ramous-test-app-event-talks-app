// Global App State
let allNotes = [];
let activeCategory = 'all';
let searchQuery = '';

// DOM Elements
const notesContainer = document.getElementById('notes-container');
const btnRefresh = document.getElementById('btn-refresh');
const refreshIcon = document.getElementById('refresh-icon');
const cacheIndicator = document.getElementById('cache-indicator');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');
const emptyStateView = document.getElementById('empty-state-view');
const btnResetFilters = document.getElementById('btn-reset-filters');

// Stats Elements
const statTotal = document.getElementById('stat-total');
const statFeatures = document.getElementById('stat-features');
const statResolved = document.getElementById('stat-resolved');
const statOther = document.getElementById('stat-other');

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    setupEventListeners();
});

// Setup Event Listeners
function setupEventListeners() {
    // Refresh button
    btnRefresh.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });

    // Search input
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        clearSearchBtn.style.display = searchQuery ? 'block' : 'none';
        filterAndRenderNotes();
    });

    // Clear Search
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        filterAndRenderNotes();
    });

    // Category Filters
    const filterButtons = document.querySelectorAll('.tag-filter');
    filterButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            filterButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeCategory = btn.dataset.category;
            filterAndRenderNotes();
        });
    });

    // Reset Filters Button
    btnResetFilters.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        
        filterButtons.forEach(b => b.classList.remove('active'));
        document.querySelector('[data-category="all"]').classList.add('active');
        activeCategory = 'all';
        
        filterAndRenderNotes();
    });
}

// Fetch Release Notes from Flask API
async function fetchReleaseNotes(forceRefresh = false) {
    showLoading();
    
    const url = forceRefresh ? '/api/release-notes?refresh=true' : '/api/release-notes';
    
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('Failed to fetch release notes');
        
        const data = await response.json();
        allNotes = data.items || [];
        
        // Update Cache Indicator
        if (data.source === 'cache') {
            cacheIndicator.style.display = 'flex';
            const cacheTime = new Date(data.last_fetched * 1000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
            cacheIndicator.innerHTML = `<i class="fa-solid fa-clock"></i> Cached (${cacheTime})`;
        } else {
            cacheIndicator.style.display = 'none';
        }
        
        updateStats();
        filterAndRenderNotes();
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showToast('Error loading release notes. Please try again.', 'error');
        notesContainer.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-triangle-exclamation empty-icon" style="color: var(--color-issue);"></i>
                <h3>Unable to Load Updates</h3>
                <p>${error.message || 'The backend server failed to parse the BigQuery release feed.'}</p>
                <button onclick="fetchReleaseNotes(true)" class="btn-primary">Try Again</button>
            </div>
        `;
    } finally {
        hideLoading();
    }
}

// Show skeletons and start spin animation
function showLoading() {
    refreshIcon.classList.add('spin');
    btnRefresh.disabled = true;
    
    notesContainer.innerHTML = `
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
    `;
    emptyStateView.style.display = 'none';
}

// Stop spinner
function hideLoading() {
    refreshIcon.classList.remove('spin');
    btnRefresh.disabled = false;
}

// Map database type to normalized dashboard category
function normalizeCategory(type) {
    const t = type.toLowerCase();
    if (t.includes('feature') || t.includes('new')) return 'feature';
    if (t.includes('resolved') || t.includes('fix') || t.includes('fixed')) return 'resolved';
    if (t.includes('issue') || t.includes('bug')) return 'issue';
    if (t.includes('deprecation') || t.includes('deprecated') || t.includes('sunset')) return 'deprecation';
    return 'other';
}

// Update Overview Statistics Panel
function updateStats() {
    let totals = { total: allNotes.length, feature: 0, resolved: 0, other: 0 };
    
    allNotes.forEach(note => {
        const cat = normalizeCategory(note.type);
        if (cat === 'feature') totals.feature++;
        else if (cat === 'resolved') totals.resolved++;
        else totals.other++;
    });
    
    statTotal.textContent = totals.total;
    statFeatures.textContent = totals.feature;
    statResolved.textContent = totals.resolved;
    statOther.textContent = totals.other;
}

// Filter and Render the Cards
function filterAndRenderNotes() {
    const filtered = allNotes.filter(note => {
        const noteCat = normalizeCategory(note.type);
        const matchesCategory = activeCategory === 'all' || noteCat === activeCategory;
        
        const textContent = `${note.date} ${note.type} ${note.text}`.toLowerCase();
        const matchesSearch = !searchQuery || textContent.includes(searchQuery);
        
        return matchesCategory && matchesSearch;
    });
    
    renderNotes(filtered);
}

// Render the final filtered card items
function renderNotes(notes) {
    notesContainer.innerHTML = '';
    
    if (notes.length === 0) {
        emptyStateView.style.display = 'block';
        return;
    }
    
    emptyStateView.style.display = 'none';
    
    notes.forEach(note => {
        const catClass = `badge-${normalizeCategory(note.type)}`;
        
        const card = document.createElement('article');
        card.className = 'note-card';
        
        // Escape HTML for text-only attributes like tweet sharing
        const safeText = note.text.replace(/"/g, '&quot;');
        
        card.innerHTML = `
            <div class="note-header">
                <div class="note-meta">
                    <span class="note-badge ${catClass}">${note.type}</span>
                    <span class="note-date"><i class="fa-regular fa-calendar-days"></i> ${note.date}</span>
                </div>
                <div class="card-actions">
                    <button class="btn-icon link-btn" onclick="copyLink('${note.link}')" title="Copy reference link">
                        <i class="fa-solid fa-link"></i>
                    </button>
                    <button class="btn-icon tweet-btn" onclick="tweetNote('${note.type}', '${safeText}', '${note.link}')" title="Share on X (Twitter)">
                        <i class="fa-brands fa-x-twitter"></i>
                    </button>
                </div>
            </div>
            <div class="note-body">
                ${note.content}
            </div>
        `;
        
        notesContainer.appendChild(card);
    });
}

// Create and open Twitter/X intent
function tweetNote(type, text, link) {
    // 280 characters limit
    // Template: "BigQuery Release [Type]: [Text] #BigQuery [Link]"
    // Space reserved for URL (typically 23 chars on X) and hashtag/formatting
    const prefix = `BigQuery [${type}]: `;
    const suffix = ` #BigQuery`;
    
    // Total static length: prefix + suffix + URL space (23) + margin
    const staticLength = prefix.length + suffix.length + 23 + 5;
    const maxTextLength = 280 - staticLength;
    
    let cleanText = text.trim();
    if (cleanText.length > maxTextLength) {
        cleanText = cleanText.substring(0, maxTextLength - 3) + '...';
    }
    
    const tweetContent = `${prefix}${cleanText}${suffix}`;
    const twitterUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetContent)}&url=${encodeURIComponent(link)}`;
    
    window.open(twitterUrl, '_blank', 'width=550,height=420');
}

// Copy Reference Link to Clipboard
function copyLink(link) {
    navigator.clipboard.writeText(link).then(() => {
        showToast('Reference link copied to clipboard!', 'success');
    }).catch(err => {
        console.error('Could not copy text: ', err);
        showToast('Failed to copy link.', 'error');
    });
}

// Show premium UI toast notifications
function showToast(message, type = 'success') {
    // Remove existing toast
    const existing = document.querySelector('.toast-msg');
    if (existing) existing.remove();
    
    const toast = document.createElement('div');
    toast.className = 'toast-msg';
    
    const icon = type === 'success' ? 'fa-check' : 'fa-circle-exclamation';
    const color = type === 'success' ? 'var(--color-feature)' : 'var(--color-issue)';
    toast.style.borderColor = color;
    
    toast.innerHTML = `
        <i class="fa-solid ${icon}" style="color: ${color};"></i>
        <span>${message}</span>
    `;
    
    document.body.appendChild(toast);
    
    // Fade out and remove
    setTimeout(() => {
        toast.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}
