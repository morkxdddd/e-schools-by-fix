const $ = (id) => document.getElementById(id);

async function refresh() {
  const tabs = await chrome.tabs.query({ url: "https://staff.e-schools.by/*" });
  const dot = $("dot");
  const title = $("statusTitle");
  const text = $("statusText");

  if (tabs.length) {
    dot.className = "dot ok";
    title.textContent = "Журнал открыт";
    text.textContent = "Нажмите кнопку с шапочкой в углу страницы";
    $("open").textContent = "Перейти в журнал";
  } else {
    dot.className = "dot";
    title.textContent = "Журнал не открыт";
    text.textContent = "Откройте staff.e-schools.by";
    $("open").textContent = "Открыть журнал";
  }
}

$("open").addEventListener("click", async () => {
  const tabs = await chrome.tabs.query({ url: "https://staff.e-schools.by/*" });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: "https://staff.e-schools.by/" });
  }
  window.close();
});

$("login").addEventListener("click", async () => {
  await chrome.tabs.create({ url: "https://staff.e-schools.by/" });
  window.close();
});

refresh();
