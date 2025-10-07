// Enhanced contentScript for LinkedIn post detection and comment auto-fill
(function () {
    const selectors = [
        "article",
        '[data-urn^="urn:li:activity:"]',
        ".feed-shared-update-v2",
    ];
    
    // Track already processed posts to avoid duplicates
    const processedPosts = new Set();
    
    function extractPostText(postEl) {
        return postEl?.innerText?.trim() || "";
    }
    
    function scanAndSend() {
        const posts = [];
        document.querySelectorAll(selectors.join(",")).forEach((el, idx) => {
            const postId = el.getAttribute("data-urn") || "post-" + idx;
            
            // Skip if we've already processed this post
            if (processedPosts.has(postId)) {
                return;
            }
            
            posts.push({
                id: postId,
                text: extractPostText(el),
                index: idx,
            });
            
            processedPosts.add(postId);
        });
        
        if (posts.length > 0) {
            chrome.runtime.sendMessage({ type: "POSTS_SNAPSHOT", posts });
        }
    }
    
    // Auto-fill comment when comment button is clicked
    function setupCommentAutoFill() {
        document.addEventListener('click', function(event) {
            // Check if clicked element is a comment button
            const commentButtonSelectors = [
                '[aria-label="Leave a comment"]',
                '[aria-label="Comment"]',
                'button.comments-comment-button',
                'button[data-control-name="comment"]'
            ];
            
            let isCommentButton = false;
            for (const selector of commentButtonSelectors) {
                if (event.target.closest(selector)) {
                    isCommentButton = true;
                    break;
                }
            }
            
            if (isCommentButton) {
                console.log("Comment button clicked, setting up auto-fill...");
                // Wait for comment box to appear then auto-fill
                setTimeout(() => autoFillComment(), 800);
            }
        });
    }
    
    async function autoFillComment() {
        try {
            // Find comment box with multiple selectors
            const commentBoxSelectors = [
                '[role="textbox"]',
                '.comments-box__text-editor',
                '.ql-editor[contenteditable="true"]',
                'div[contenteditable="true"]'
            ];
            
            let commentBox = null;
            for (const selector of commentBoxSelectors) {
                commentBox = document.querySelector(selector);
                if (commentBox && commentBox.offsetParent !== null) {
                    break;
                }
            }
            
            if (!commentBox) {
                console.log("Comment box not found yet, retrying...");
                setTimeout(() => autoFillComment(), 500);
                return;
            }
            
            // Show "Generating Comment..." immediately
            fillCommentBox(commentBox, "Generating Comment...");
            
            // Get the current post text to generate AI comment
            const post = findParentPost(commentBox);
            if (post) {
                const postText = extractPostText(post);
                await generateAndFillAIComment(postText, commentBox);
            } else {
                // Fallback to stored comment
                useStoredComment(commentBox);
            }
            
        } catch (error) {
            console.error("Error in autoFillComment:", error);
        }
    }
    
    function findParentPost(element) {
        return element.closest('article, [data-urn^="urn:li:activity:"]');
    }
    
    async function generateAndFillAIComment(postText, commentBox) {
        return new Promise((resolve) => {
            // Check if API key exists first
            chrome.storage.sync.get("geminiApiKey", ({ geminiApiKey }) => {
                if (!geminiApiKey) {
                    console.error("No Gemini API key found");
                    fillCommentBox(commentBox, "Please set Gemini API key in extension settings");
                    resolve();
                    return;
                }
                
                // Send message to background script to generate comment
                chrome.runtime.sendMessage(
                    { 
                        action: "generateComment", 
                        postText: postText 
                    },
                    (response) => {
                        if (response && response.suggestion && !response.error) {
                            fillCommentBox(commentBox, response.suggestion);
                            console.log("AI comment generated and filled:", response.suggestion);
                        } else {
                            console.error("Failed to generate AI comment:", response?.error);
                            // If AI fails, show a default comment
                            fillCommentBox(commentBox, "Great insights! Thanks for sharing.");
                        }
                        resolve();
                    }
                );
            });
        });
    }
    
    function useStoredComment(commentBox) {
        chrome.storage.local.get(['autoCommentText'], function(result) {
            const commentText = result.autoCommentText || "Great post! Thanks for sharing.";
            fillCommentBox(commentBox, commentText);
            console.log("Stored comment filled:", commentText);
        });
    }
    
    function fillCommentBox(commentBox, commentText) {
        // Clear and focus
        commentBox.focus();
        commentBox.innerHTML = '';
        
        // Use multiple methods to ensure text is inserted
        try {
            commentBox.textContent = commentText;
        } catch (e) {
            commentBox.innerHTML = commentText;
        }
        
        // Alternative method using execCommand (more reliable)
        try {
            document.execCommand('selectAll', false, null);
            document.execCommand('insertText', false, commentText);
        } catch (e) {
            console.log("execCommand not supported, using fallback");
        }
        
        // Trigger events to make LinkedIn detect the change
        const events = ['input', 'change', 'keydown', 'keyup', 'keypress'];
        events.forEach(eventType => {
            commentBox.dispatchEvent(new Event(eventType, { bubbles: true }));
        });
        
        // Additional LinkedIn specific events
        commentBox.dispatchEvent(new Event('focus', { bubbles: true }));
        commentBox.dispatchEvent(new Event('blur', { bubbles: true }));
        commentBox.dispatchEvent(new Event('focus', { bubbles: true }));
        
        console.log("Comment filled successfully:", commentText);
        
        // Auto-submit after 2 seconds if it's not the "Generating..." message
        if (commentText !== "Generating Comment..." && !commentText.includes("Please set Gemini API")) {
            setTimeout(() => autoSubmitComment(), 2000);
        }
    }
    
    // Auto-submit the comment
    function autoSubmitComment() {
        const submitButtonSelectors = [
            'button.comment-submit-button',
            'button[aria-label="Post"]',
            'button[aria-label="Send"]',
            'button[data-control-name="comment_submit"]'
        ];
        
        let submitBtn = null;
        for (const selector of submitButtonSelectors) {
            submitBtn = document.querySelector(selector);
            if (submitBtn && !submitBtn.disabled) break;
        }
        
        if (submitBtn && !submitBtn.disabled) {
            submitBtn.click();
            console.log("Comment auto-submitted!");
        } else {
            console.log("Submit button not found or disabled");
        }
    }
    
    // More targeted observer configuration
    const observer = new MutationObserver((mutations) => {
        let shouldScan = false;
        
        for (const mutation of mutations) {
            if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
                shouldScan = true;
                break;
            }
        }
        
        if (shouldScan) {
            setTimeout(scanAndSend, 300);
        }
    });
    
    // Start observing
    observer.observe(document.body, { 
        childList: true, 
        subtree: true,
        attributes: false,
        characterData: false
    });
    
    // Initialize
    setupCommentAutoFill();
    
    // Initial scan with retry for slow loading
    setTimeout(scanAndSend, 1000);
    setTimeout(scanAndSend, 3000);
})();