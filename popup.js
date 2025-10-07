const postsEl = document.getElementById('posts');
const statusEl = document.getElementById('status');
const statusText = document.getElementById('statusText');
const postsContainer = document.getElementById('postsContainer');
const suggestionsPanel = document.getElementById('suggestionsPanel');
const suggestionText = document.getElementById('suggestionText');
const approveBtn = document.getElementById('approveBtn');
const rejectBtn = document.getElementById('rejectBtn');
const cancelBtn = document.getElementById('cancelBtn');
const postBadge = document.getElementById('postBadge');

let postsSnapshot = [];
let selectedPostIndex = null;
let currentGenerated = '';
let isGenerating = false;

// Initialize
window.addEventListener('load', init);

function init() {
  setupEventListeners();
  checkCurrentTab();
}

function setupEventListeners() {
  approveBtn.addEventListener('click', handleApprove);
  rejectBtn.addEventListener('click', handleRegenerate);
  cancelBtn.addEventListener('click', handleCancel);
}

function checkCurrentTab() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    if (!tab) {
      setStatus('No active tab found', 'error');
      return;
    }

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
      setStatus('Cannot run on browser internal pages', 'error');
      return;
    }

    if (!tab.url.includes('linkedin.com')) {
      setStatus('Please navigate to LinkedIn.com', 'error');
      return;
    }

    // Inject content script if needed and start scanning
    setStatus('Scanning LinkedIn feed', 'scanning');
    chrome.tabs.sendMessage(tab.id, { type: 'REQUEST_POSTS' }, (response) => {
      if (chrome.runtime.lastError) {
        // Content script not ready, inject it
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['contentScript.js']
        }, () => {
          setTimeout(() => setStatus('Ready - click a post to generate comment', 'success'), 1000);
        });
      }
    });
  });
}

function setStatus(message, type = 'scanning') {
  statusText.textContent = message;
  statusEl.className = `status ${type}`;
}

function renderPosts() {
  postsEl.innerHTML = '';

  if (!postsSnapshot.length) {
    postsContainer.innerHTML = `
      <div class="empty-state">
        <div class="icon">📝</div>
        <div>No posts detected</div>
        <div style="font-size: 11px; margin-top: 8px;">Scroll through your LinkedIn feed to detect posts</div>
      </div>
    `;
    return;
  }

  setStatus(`Found ${postsSnapshot.length} posts - click to generate comment`, 'success');

  postsSnapshot.forEach((post, index) => {
    const postElement = document.createElement('div');
    postElement.className = `post-item ${selectedPostIndex === index ? 'selected' : ''}`;
    postElement.innerHTML = `
      <div class="post-text">${escapeHtml(post.text)}</div>
      <div class="post-meta">
        <span>Post #${index + 1}</span>
        <span>${post.text.length} chars</span>
      </div>
    `;
    postElement.addEventListener('click', () => selectPost(index));
    postsEl.appendChild(postElement);
  });
}

function selectPost(index) {
  // Remove previous selection
  const previouslySelected = postsEl.querySelector('.selected');
  if (previouslySelected) {
    previouslySelected.classList.remove('selected');
  }

  // Set new selection
  selectedPostIndex = index;
  const currentPost = postsEl.children[index];
  if (currentPost) {
    currentPost.classList.add('selected');
  }

  // Show suggestions panel
  suggestionsPanel.classList.add('visible');
  postBadge.textContent = `Post #${index + 1}`;
  suggestionText.textContent = 'Generating AI suggestion...';
  suggestionText.className = 'suggestion-text generating';
  
  // Disable buttons while generating
  approveBtn.disabled = true;
  rejectBtn.disabled = true;
  
  generateSuggestion(index);
}

async function generateSuggestion(postIndex) {
  if (isGenerating) return;
  
  isGenerating = true;
  const post = postsSnapshot[postIndex];
  
  try {
    const response = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { 
          action: 'generateComment', 
          postText: post.text 
        }, 
        resolve
      );
    });

    if (response.error) {
      throw new Error(response.error);
    }

    currentGenerated = response.suggestion;
    suggestionText.textContent = currentGenerated;
    suggestionText.className = 'suggestion-text';
    
    // Enable buttons
    approveBtn.disabled = false;
    rejectBtn.disabled = false;
    
  } catch (error) {
    suggestionText.textContent = `Error: ${error.message}`;
    suggestionText.className = 'suggestion-text';
  } finally {
    isGenerating = false;
  }
}

function handleApprove() {
  if (selectedPostIndex === null || !currentGenerated) return;

  const defaultComment = currentGenerated.split('\n')[0] || currentGenerated;
  const comment = prompt('Edit your comment before posting:', defaultComment);
  
  if (!comment) return;

  // Show posting status
  suggestionText.textContent = 'Posting comment...';
  approveBtn.disabled = true;
  rejectBtn.disabled = true;

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.tabs.sendMessage(
      tabs[0].id, 
      { 
        type: 'POST_COMMENT', 
        postIndex: selectedPostIndex, 
        comment: comment 
      },
      (response) => {
        if (response?.success) {
          suggestionText.textContent = '✅ Comment posted successfully!';
          setTimeout(handleCancel, 2000);
        } else {
          suggestionText.textContent = `❌ Failed to post: ${response?.error || 'Unknown error'}`;
          approveBtn.disabled = false;
          rejectBtn.disabled = false;
        }
      }
    );
  });
}

function handleRegenerate() {
  if (selectedPostIndex !== null) {
    generateSuggestion(selectedPostIndex);
  }
}

function handleCancel() {
  suggestionsPanel.classList.remove('visible');
  selectedPostIndex = null;
  currentGenerated = '';
  
  // Clear selection
  const selected = postsEl.querySelector('.selected');
  if (selected) {
    selected.classList.remove('selected');
  }
}

// Utility function to escape HTML
function escapeHtml(unsafe) {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Listen for posts updates from content script
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'POSTS_SNAPSHOT') {
    postsSnapshot = message.posts || [];
    renderPosts();
  }
});

// Request latest posts when popup opens
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  if (tabs[0] && !tabs[0].url.startsWith('chrome://') && !tabs[0].url.startsWith('edge://')) {
    chrome.tabs.sendMessage(tabs[0].id, { type: 'REQUEST_POSTS' });
  }
});
