chrome.action.onClicked.addListener((tab) => {
  const url = new URL(chrome.runtime.getURL("archive.html"));
  url.searchParams.set("tab", tab.id);
  chrome.tabs.create({ url: url.href });
});
