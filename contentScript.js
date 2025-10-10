(function () {
    const OBSERVED_SELECTORS = [
        "article",
        '[data-urn^="urn:li:activity:"]',
        ".feed-shared-update-v2",
        ".scaffold-finite-scroll__content > div > div",
    ];

    const COMMENT_BUTTON_SELECTORS = [
        '[aria-label="Leave a comment"]',
        '[aria-label="Comment"]',
        "button.comments-comment-button",
        'button[data-control-name="comment"]',
        ".social-actions-button.comment-button",
    ];

    const COMMENT_BOX_SELECTORS = [
        ".comments-box-form__contenteditable",
        '.ql-editor[contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]',
        ".comment-input__editor",
    ];

    let isGenerating = false;
    const processedPosts = new Set();

    function extractPostText(postEl) {
        // Remove unnecessary elements to get clean post text
        const clone = postEl.cloneNode(true);
        const elementsToRemove = clone.querySelectorAll(
            "button, .feed-shared-social-actions, .feed-shared-actor, .feed-shared-header, .embedded-upsell"
        );
        elementsToRemove.forEach((el) => el.remove());

        return clone.textContent.replace(/\s+/g, " ").trim().substring(0, 2000);
    }

    function findParentPost(element) {
        let current = element;
        while (current && current !== document.body) {
            if (
                current.matches &&
                (current.matches("article") ||
                    current
                        .getAttribute("data-urn")
                        ?.startsWith("urn:li:activity:") ||
                    current.classList?.contains("feed-shared-update-v2"))
            ) {
                return current;
            }
            current = current.parentElement;
        }
        return null;
    }

    function waitForElement(selectors, timeout = 5000) {
        return new Promise((resolve) => {
            const startTime = Date.now();

            function check() {
                for (const selector of selectors) {
                    const element = document.querySelector(selector);
                    if (element && element.offsetParent !== null) {
                        resolve(element);
                        return;
                    }
                }

                if (Date.now() - startTime >= timeout) {
                    resolve(null);
                    return;
                }

                setTimeout(check, 200);
            }

            check();
        });
    }

    async function generateAndFillAIComment(postText, commentBox) {
        if (isGenerating) {
            console.log("Already generating a comment");
            return;
        }

        isGenerating = true;

        return new Promise((resolve) => {
            chrome.storage.sync.get("geminiApiKey", ({ geminiApiKey }) => {
                if (!geminiApiKey) {
                    fillCommentBox(
                        commentBox,
                        "⚠️ Please set your Gemini API key in extension settings"
                    );
                    isGenerating = false;
                    resolve();
                    return;
                }

                // Show generating message
                fillCommentBox(
                    commentBox,
                    "🔄 Generating meaningful comment..."
                );

                chrome.runtime.sendMessage(
                    {
                        action: "generateComment",
                        postText: postText,
                    },
                    (response) => {
                        isGenerating = false;

                        if (chrome.runtime.lastError) {
                            fillCommentBox(
                                commentBox,
                                "❌ Extension error. Please refresh the page."
                            );
                            console.error(
                                "Runtime error:",
                                chrome.runtime.lastError
                            );
                            resolve();
                            return;
                        }

                        if (response?.error) {
                            fillCommentBox(commentBox, `❌ ${response.error}`);
                            console.error("API error:", response.error);
                        } else if (response?.suggestion) {
                            fillCommentBox(commentBox, response.suggestion);
                            console.log("✅ AI comment generated successfully");
                        } else {
                            fillCommentBox(
                                commentBox,
                                "💡 This is an insightful perspective. Thanks for sharing!"
                            );
                        }
                        resolve();
                    }
                );
            });
        });
    }

    function fillCommentBox(commentBox, commentText) {
        if (!commentBox || !commentBox.isConnected) {
            console.error("Comment box not available");
            return;
        }

        try {
            commentBox.focus();

            // Clear old content
            commentBox.innerHTML = "";

            // Use Range + InputEvent for better React compatibility
            const selection = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(commentBox);
            selection.removeAllRanges();
            selection.addRange(range);

            // Insert text properly
            const textNode = document.createTextNode(commentText);
            commentBox.appendChild(textNode);

            // Trigger React input/update events so LinkedIn detects it
            const inputEvent = new InputEvent("input", {
                bubbles: true,
                cancelable: true,
                inputType: "insertText",
                data: commentText,
            });
            commentBox.dispatchEvent(inputEvent);

            // Also trigger additional events for safety
            ["change", "keydown", "keyup"].forEach((type) => {
                commentBox.dispatchEvent(new Event(type, { bubbles: true }));
            });

            console.log(
                "📝 Comment filled:",
                commentText.substring(0, 60) + "..."
            );
        } catch (error) {
            console.error("Error filling comment box:", error);
        }
    }

    async function handleCommentButtonClick(event) {
        for (const selector of COMMENT_BUTTON_SELECTORS) {
            if (event.target.closest(selector)) {
                console.log(
                    "💬 Comment button clicked, preparing AI comment..."
                );

                // Wait a little for LinkedIn to create the comment box
                setTimeout(async () => {
                    try {
                        // 🔹 Find which post was clicked
                        const postElement = findParentPost(event.target);
                        if (!postElement) {
                            console.log("❌ No parent post found");
                            return;
                        }

                        // 🔹 Try to find the comment box inside that post
                        let commentBox = null;
                        for (const boxSelector of COMMENT_BOX_SELECTORS) {
                            commentBox = postElement.querySelector(boxSelector);
                            if (commentBox) break;
                        }

                        // 🔹 If not found yet, wait a bit and check again (LinkedIn loads it dynamically)
                        if (!commentBox) {
                            console.log(
                                "⏳ Waiting for comment box inside the clicked post..."
                            );
                            for (let i = 0; i < 10; i++) {
                                await new Promise((r) => setTimeout(r, 300));
                                for (const boxSelector of COMMENT_BOX_SELECTORS) {
                                    commentBox =
                                        postElement.querySelector(boxSelector);
                                    if (commentBox) break;
                                }
                                if (commentBox) break;
                            }
                        }

                        if (!commentBox) {
                            console.log(
                                "❌ Comment box not found in this post"
                            );
                            return;
                        }

                        // 🔹 Extract post text & generate comment
                        const postText = extractPostText(postElement);
                        if (postText.length > 10) {
                            await generateAndFillAIComment(
                                postText,
                                commentBox
                            );
                        } else {
                            fillCommentBox(
                                commentBox,
                                "💡 Interesting insights! Appreciate the perspective."
                            );
                        }
                    } catch (error) {
                        console.error(
                            "Error in comment generation flow:",
                            error
                        );
                    }
                }, 300);

                break;
            }
        }
    }

    function initializeExtension() {
        console.log("🚀 LinkedIn AI Comment Generator initialized");

        // Set up click listener for comment buttons
        document.addEventListener("click", handleCommentButtonClick, true);

        // Observe for dynamically loaded content
        const observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                if (
                    mutation.type === "childList" &&
                    mutation.addedNodes.length > 0
                ) {
                    // Re-attach listeners to new content
                    setTimeout(() => {
                        document.addEventListener(
                            "click",
                            handleCommentButtonClick,
                            true
                        );
                    }, 100);
                    break;
                }
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true,
        });

        // Handle page navigation (SPA)
        let currentUrl = location.href;
        setInterval(() => {
            if (location.href !== currentUrl) {
                currentUrl = location.href;
                console.log("📍 Page changed, reinitializing...");
                document.addEventListener(
                    "click",
                    handleCommentButtonClick,
                    true
                );
            }
        }, 1000);
    }

    // Start the extension when page is ready
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initializeExtension);
    } else {
        initializeExtension();
    }
})();
