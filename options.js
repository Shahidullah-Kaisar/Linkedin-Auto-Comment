const input = document.getElementById("apiKey"),
    status = document.getElementById("status"),
    saveBtn = document.getElementById("save");
chrome.storage.sync.get("geminiApiKey", (data) => {
    if (data.geminiApiKey) input.value = data.geminiApiKey;
});
saveBtn.onclick = () => {
    chrome.storage.sync.set({ geminiApiKey: input.value }, () => {
        status.textContent = "Saved";
        setTimeout(() => (status.textContent = ""), 2000);
    });
};
