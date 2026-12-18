(() => {
  "use strict";
  const historyKey = "elfRoastRecordFinal.v1";
  const folderKey = "elfRoastRecordFinal.folders.v1";
  const $ = selector => document.querySelector(selector);
  const sheet = $(".sheet");
  const altitudeField = sheet.querySelector("#paperAltitude");
  altitudeField.querySelector("em").remove();
  altitudeField.classList.remove("unit");
  const preview = $(".handwriting-preview");
  document.title = "焙煎ファイル | ELF Roast Record";
  preview.setAttribute("aria-label", "焙煎記録用紙");
  document.body.insertAdjacentHTML("afterbegin", `
    <header class="file-head">
      <img src="./logo.png" alt="ELF"><strong>焙煎ファイル</strong>
      <a href="./index.html">焙煎記録へ</a>
    </header>
    <aside>
      <div class="filters">
        <select id="folder" aria-label="フォルダ"></select>
        <button id="manage">整理</button>
      </div>
      <input id="search" type="search" placeholder="日付・国名・農園・品種で検索" aria-label="記録を検索">
      <div data-backup-tools></div>
      <p id="recordNotice" role="status" hidden></p>
      <div id="entries"></div>
    </aside>
    <div class="file-tools">
      <nav aria-label="用紙のページ">
        <button id="paper" aria-pressed="true">1　記録用紙</button>
        <button id="profile" aria-pressed="false">2　プロファイル</button>
      </nav>
      <button id="prev" aria-label="前の記録">‹</button>
      <output id="position"></output>
      <button id="next" aria-label="次の記録">›</button>
      <button id="zoom" aria-pressed="false">拡大</button>
      <button id="print">A4印刷</button>
      <div class="ror-controls" data-ror-controls hidden></div>
    </div>
    <dialog aria-label="フォルダ整理">
      <h2>フォルダ整理</h2>
      <p id="target"></p>
      <div id="membership"></div>
      <form id="create">
        <input required maxlength="40" placeholder="新しいフォルダ名" aria-label="新しいフォルダ名">
        <button>作成</button>
      </form>
      <button id="close">完了</button>
    </dialog>`);
  preview.insertAdjacentHTML("afterend", '<pre id="extra"></pre>');
  const stage = $(".handwriting-stage");
  stage.insertAdjacentHTML("beforeend", `
    <article class="sheet profile-page" aria-label="焙煎プロファイル">
      <div class="profile-heading">
        <h2>焙煎プロファイル</h2>
        <span>温度（℃）</span><span>ROR（℃/min）</span>
      </div>
      <div class="profile-plot">
        <canvas aria-label="焙煎温度とRORの推移" role="img"></canvas>
        <p>この記録にはグラフに表示できる温度データがありません</p>
      </div>
      <div class="profile-events"></div>
    </article>`);
  const profile = $(".profile-page");
  const header = $(".sheet-header").cloneNode(true);
  header.querySelector(".sheet-type").textContent = "ROAST PROFILE   2 / 2";
  profile.prepend(header);

  function changePage(showProfile) {
    stage.classList.toggle("show-profile", showProfile);
    $(".file-tools").classList.toggle("profile-visible", showProfile);
    $("#paper").setAttribute("aria-pressed", String(!showProfile));
    $("#profile").setAttribute("aria-pressed", String(showProfile));
    $("#extra").hidden = showProfile;
    preview.scrollTo(0, 0);
  }
  $("#paper").onclick = () => changePage(false);
  $("#profile").onclick = () => changePage(true);

  function fillProfile(record) {
    header.querySelector("p").textContent = record ? title(record) : "";
    const events = $(".profile-events");
    events.replaceChildren();
    sheet.querySelectorAll(".event-table tbody tr").forEach(row => {
      const [name, time, temp] = Array.from(row.cells, cell => cell.textContent);
      const item = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = name;
      item.append(label, time || "―", "  /  ", temp ? temp + "℃" : "―");
      events.append(item);
    });
    drawProfile(record);
  }

  function drawProfile(record) {
    window.drawFileProfile(profile.querySelector("canvas"), record || {});
  }
  const dialog = $("dialog");
  const folder = $("#folder");
  let requestedRecordId = new URLSearchParams(window.location.search).get("record");
  let records = [], folders = [], results = [], current;
  window.initializeFileRorControls(() => drawProfile(current));
  let enlarged = false;
  const normalize = s => s.normalize("NFKC").trim().toLowerCase();
  const title = r => [r.basic?.roastDate, r.bean?.country, r.bean?.farm].filter(Boolean).join(" / ") || "名称未入力";

  function refresh() {
    try {
      const history = JSON.parse(localStorage.getItem(historyKey) || "[]");
      const saved = JSON.parse(localStorage.getItem(folderKey) || "[]");
      if (!Array.isArray(history) || !Array.isArray(saved)) throw Error();
      records = history.sort((a,b) => (b.basic?.roastDate || "").localeCompare(a.basic?.roastDate || ""));
      folders = saved;
    } catch {
      $("#entries").textContent = "保存データを読み込めません。";
      $("#manage").disabled = true;
      return;
    }
    const selected = folder.value;
    folder.replaceChildren(new Option("すべての記録", ""), new Option("未分類", "-"));
    for (const item of folders) folder.add(new Option(item.name, item.id));
    folder.value = selected;
    if (folder.selectedIndex < 0) folder.selectedIndex = 0;
    filter();
    if (dialog.open) showFolders();
  }

  function filter() {
    const query = normalize($("#search").value);
    const group = folders.find(f => f.id === folder.value);
    results = records.filter(r => {
      if (group && !group.ids.includes(r.id)) return false;
      if (folder.value === "-" && folders.some(f => f.ids.includes(r.id))) return false;
      return normalize([title(r), r.bean?.variety, r.bean?.process, r.memo].join(" ")).includes(query);
    });
    const list = $("#entries");
    list.replaceChildren();
    if (!results.length) list.textContent = records.length ? "該当する記録はありません" : "保存済みの焙煎記録がありません";
    results.forEach((record, index) => {
      const button = document.createElement("button");
      const date = document.createElement("small");
      date.textContent = record.basic?.roastDate || "日付未入力";
      const bean = record.bean || {};
      button.append(date, [bean.country, bean.farm, bean.variety].filter(Boolean).join(" / ") || "生豆情報なし");
      button.onclick = () => select(index);
      list.append(button);
    });
    const index = results.findIndex(record => record.id === (requestedRecordId || current?.id));
    const requestedRecordMissing = Boolean(requestedRecordId) && index === -1;
    const notice = $("#recordNotice");
    notice.hidden = !requestedRecordMissing;
    notice.textContent = requestedRecordMissing ? "指定の記録はこの端末の履歴にありません。" : "";
    select(requestedRecordMissing ? -1 : Math.max(0, index));
  }

  function select(index) {
    current = results[index];
    if (current) {
      requestedRecordId = null;
      $("#recordNotice").hidden = true;
    }
    $("#position").value = current ? `${index + 1} / ${results.length}` : "0 / 0";
    $("#prev").disabled = index <= 0;
    $("#next").disabled = !current || index >= results.length - 1;
    $("#prev").onclick = () => select(index - 1);
    $("#next").onclick = () => select(index + 1);
    $("#zoom").disabled = !current;
    $("#print").disabled = !current;
    $("#extra").textContent = "";
    $("#entries").querySelectorAll("button").forEach((button,i) => {
      button.setAttribute("aria-current", String(i === index));
      if (i === index) button.scrollIntoView({block:"nearest", inline:"nearest"});
    });
    fillSheet(current || {});
    fillProfile(current);
    preview.scrollLeft = 0;
    fit();
  }

  function fillSheet(record) {
    const extra = [];
    const {basic = {}, bean = {}, charge = {}, events = {}, phases = {}, logs = []} = record;
    const values = [basic.roastDate, basic.airTemp, bean.country, bean.farm, bean.variety,
      bean.process, window.formatRoastAltitude(bean.altitude), charge.greenWeight, charge.chargeTemp, charge.roastedWeight, charge.weightLoss];
    sheet.querySelectorAll(".line-field b").forEach((field,i) => {
      field.textContent = values[i] ?? "";
      if (field.scrollWidth > field.clientWidth) extra.push(field.previousElementSibling.textContent + "　" + field.textContent);
    });
    sheet.querySelectorAll(".weather-row label").forEach(label => {
      label.querySelector("i").textContent = label.lastChild.textContent === basic.weather ? "✓" : "";
    });
    function rowValues(row, data) {
      data.forEach((v,i) => { row.cells[i+1].textContent = v ?? ""; });
    }
    sheet.querySelectorAll(".event-table tbody tr").forEach((row,i) => {
      const event = events[["bottom","dryEnd","firstCrack","endTemp"][i]];
      rowValues(row, [event?.time, event?.temp]);
    });
    sheet.querySelectorAll(".phase-table tbody tr").forEach(row => {
      const phase = phases[row.cells[0].textContent];
      const s = phase?.seconds;
      rowValues(row, [Number.isFinite(s) ? Math.floor(s/60) + ":" + String(s%60).padStart(2,"0") : "",
        Number.isFinite(phase?.ratio) ? Number(phase.ratio.toFixed(1)) + "%" : ""]);
    });
    const fields = log => [log?.temp, log?.ror, log?.gas, log?.damper];
    sheet.querySelectorAll(".log-table tbody tr").forEach((row,i) => {
      const values = fields(i % 2 ? record.halfLogs?.[(i-1)/2] : logs[i/2]);
      rowValues(row, values);
      if ([...row.cells].some(cell => cell.scrollWidth > cell.clientWidth)) {
        extra.push(row.cells[0].textContent + "　" + ["温度","ROR","ガス圧","ダンパー"].map((label,j) =>
          label + " " + (values[j] || "ー")).join("　"));
      }
    });
    const memo = $(".memo-lines");
    memo.textContent = record.memo || "";
    if (memo.scrollHeight > memo.clientHeight + 1) extra.push("焙煎メモ全文\n" + record.memo);
    $("#extra").textContent = extra.join("\n");
  }

  function showFolders() {
    $("#target").textContent = current ? title(current) : "記録未選択";
    const membership = $("#membership");
    membership.replaceChildren();
    folders.forEach(f => {
      const row = document.createElement("div");
      const label = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.disabled = !current;
      check.checked = !!current && f.ids.includes(current.id);
      check.onchange = () => {
        if (check.checked) f.ids.push(current.id);
        else f.ids = f.ids.filter(id => id !== current.id);
        saveFolders();
      };
      label.append(check, f.name);
      const remove = document.createElement("button");
      remove.textContent = "削除";
      remove.onclick = () => {
        if (!confirm("「" + f.name + "」を削除しますか？ 焙煎記録は残ります。")) return;
        folders = folders.filter(item => item !== f);
        saveFolders();
      };
      row.append(label, remove);
      membership.append(row);
    });
  }

  function saveFolders() {
    try {
      localStorage.setItem(folderKey, JSON.stringify(folders));
      showFolders();
    } catch {
      alert("フォルダを保存できませんでした。");
      refresh();
    }
  }
  $("#create").onsubmit = event => {
    event.preventDefault();
    const input = $("#create input");
    const name = input.value.trim();
    if (!name || folders.some(f => normalize(f.name) === normalize(name))) {
      alert("空欄や同じ名前は使えません。");
      return;
    }
    folders.push({id: String(Date.now()), name, ids: current ? [current.id] : []});
    saveFolders();
    input.value = "";
  };
  $("#manage").onclick = () => { showFolders(); dialog.showModal(); };
  $("#close").onclick = () => dialog.close();
  dialog.onclose = refresh;
  folder.onchange = filter;
  $("#search").oninput = filter;
  $("#print").onclick = () => {
    if (!current) return;
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    const filename = "elf-roast-" + (current.basic?.roastDate || "record") + ".pdf";
    const button = $("#print");
    button.disabled = true;
    try {
      const pdf = window.createRoastPdf(sheet, profile);
      const url = URL.createObjectURL(pdf);
      if (tab && !tab.closed) {
        tab.location.replace(url);
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.append(link);
        link.click();
        link.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 300000);
    } catch {
      if (tab) tab.close();
      window.alert("印刷用PDFを作成できませんでした。ページを再読み込みしてお試しください。");
    } finally {
      button.disabled = !current;
    }
  };

  function fit() {
    const scale = enlarged ? 1.25 : Math.min(1, preview.clientWidth / sheet.offsetWidth);
    stage.style.setProperty("--preview-scale", scale);
    stage.style.width = Math.floor(sheet.offsetWidth * scale) + "px";
    stage.style.height = Math.ceil(sheet.offsetHeight * scale) + "px";
  }
  $("#zoom").onclick = () => {
    enlarged = !enlarged;
    $("#zoom").textContent = enlarged ? "全体" : "拡大";
    $("#zoom").setAttribute("aria-pressed", String(enlarged));
    fit();
  };
  window.addEventListener("storage", event => {
    if (!event.key || [historyKey, folderKey].includes(event.key)) refresh();
  });
  window.addEventListener("roastbackuprestore", refresh);
  window.addEventListener("pageshow", refresh);
  window.addEventListener("resize", fit);
  window.addEventListener("load", refresh);
  refresh();
})();
