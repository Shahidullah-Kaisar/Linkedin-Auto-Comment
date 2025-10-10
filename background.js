chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "generateComment") {
    chrome.storage.sync.get("geminiApiKey", async ({ geminiApiKey }) => {
      if (!geminiApiKey) {
        sendResponse({ error: "Please set your Gemini API key in the extension settings." });
        return;
      }

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${geminiApiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{
                parts: [{
                  text: `Generate exactly ONE short, professional LinkedIn comment for this post. Requirements:
- 1-2 short sentences maximum
- Friendly, professional, and natural tone
- Sound authentic and engaging, not robotic or repetitive
- Be specific and relevant to the post content
- Avoid generic phrases like "Great post" or "Thanks for sharing"
- Maximum 280 characters
- Return ONLY the comment text, no explanations or quotes

Post content: "${request.postText.substring(0, 1500)}"

Comment:`
                }]
              }],
              generationConfig: {
                temperature: 0.8,
                topK: 40,
                topP: 0.95,
                maxOutputTokens: 120,
              }
            }),
          }
        );

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error?.message || `API error: ${response.status}`);
        }

        const data = await response.json();
        let suggestion = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 
                        "This is valuable insight - appreciate you sharing this perspective!";
        
        // Clean the response
        suggestion = suggestion.replace(/^["'`]|["'`]$/g, '').trim();
        
        // Take only the first line if multiple lines
        const firstLine = suggestion.split('\n')[0].trim();
        suggestion = firstLine;
        
        // Validate length and quality
        if (suggestion.length > 280) {
          suggestion = suggestion.substring(0, 277) + '...';
        }
        
        // Replace if too generic
        const genericPatterns = /^(great post|thanks for sharing|nice post|awesome|interesting)$/i;
        if (genericPatterns.test(suggestion.replace(/[^\w\s]/g, '').toLowerCase()) || suggestion.length < 15) {
          suggestion = "This perspective really resonates with current industry trends. Appreciate you sharing!";
        }
        
        sendResponse({ suggestion });
      } catch (err) {
        console.error("Gemini API error:", err);
        sendResponse({ 
          error: err.message.includes('API key') 
            ? "Invalid API key. Please check your Gemini API key in settings."
            : "Failed to generate comment. Please try again." 
        });
      }
    });
    return true;
  }
});