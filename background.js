chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "generateComment") {
    chrome.storage.sync.get("geminiApiKey", async ({ geminiApiKey }) => {
      if (!geminiApiKey) {
        sendResponse({ error: "No Gemini API key set in options." });
        return;
      }

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiApiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{
                parts: [{
                  text: `Generate exactly ONE short, professional LinkedIn comment (max 100 characters) for this post. Only return the comment text, nothing else:\n\n${request.postText}`
                }]
              }]
            }),
          }
        );

        const data = await response.json();
        let suggestion = data?.candidates?.[0]?.content?.parts?.[0]?.text || "Great post! Thanks for sharing.";
        
        // Clean the response - remove any quotes, extra spaces, or unwanted text
        suggestion = suggestion.replace(/^["']|["']$/g, '').trim();
        
        // If response contains multiple lines, take only the first one
        if (suggestion.includes('\n')) {
          suggestion = suggestion.split('\n')[0].trim();
        }
        
        sendResponse({ suggestion });
      } catch (err) {
        sendResponse({ error: err.message });
      }
    });
    return true; // Keep the message channel open for async response
  }
});