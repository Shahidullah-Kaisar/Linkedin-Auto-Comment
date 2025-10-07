# LinkedIn Auto Commenter Gemini

## What it does
- Detects LinkedIn posts on feed.
- Uses Gemini API to generate short comment suggestions.
- Approve/edit in popup and post directly.

## Installation
1. Download folder and unzip.
2. Open Chrome → Extensions → Developer mode → Load unpacked → select this folder.
3. Open Options → Paste Gemini API key and save.
4. Open LinkedIn feed, open popup, select post, generate suggestion, approve & post.

## Notes
- You must supply your own Gemini API key.
- Posting is via DOM simulation; LinkedIn may change HTML, may fail.
