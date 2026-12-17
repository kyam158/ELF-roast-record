(() => {
  "use strict";

  const historyKey = "elfRoastRecordFinal.v1";
  const folderKey = "elfRoastRecordFinal.folders.v1";
  const format = "elf-roast-record-backup";
  const sections = [
    ["basic", [["roastDate", "焙煎日"], ["weather", "天気"], ["airTemp", "気温"]]],
    ["bean", [["country", "国名"], ["farm", "農園"], ["variety", "品種"], ["process", "プロセス"], ["altitude", "標高"]]],
    ["charge", [["greenWeight", "生豆重量"], ["chargeTemp", "投入温度"], ["roastedWeight", "焙煎後重量"]]]
  ];
  const events = [["bottom", "BOTTOM"], ["dryEnd", "DRY END"], ["firstCrack", "FC"], ["endTemp", "END"]];

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function validId(value) {
    return typeof value === "string" && /^[A-Za-z0-9_.-]+$/.test(value);
  }

  function unique(items, getKey) {
    return new Set(items.map(getKey)).size === items.length;
  }

  function validFields(value, fields) {
    return isObject(value) && fields.every(key => {
      const entry = value[key];
      return entry == null || typeof entry === "string" || Number.isFinite(entry);
    });
  }

  function validRecord(record) {
    if (!isObject(record) || !validId(record.id) ||
        !validFields(record, ["memo", "savedAt", "updatedAt"]) ||
        !validFields(record.charge, ["weightLoss"]) ||
        ![record.memo, record.basic?.roastDate, record.bean?.country, record.bean?.process, record.bean?.variety]
          .every(value => value == null || typeof value === "string") ||
        !sections.every(([key, fields]) => validFields(record[key], fields.map(([field]) => field)))) {
      return false;
    }
    if (record.events != null && (!isObject(record.events) || !events.every(([key]) =>
      record.events[key] == null || validFields(record.events[key], ["time", "temp"])))) {
      return false;
    }
    if (record.phases != null && (!isObject(record.phases) ||
        !["Dry", "Maillard", "Development", "TOTAL"].every(key => {
          const phase = record.phases[key];
          return phase == null || (isObject(phase) &&
            Number.isInteger(phase.seconds) && phase.seconds >= 0 && Number.isFinite(phase.ratio));
        }))) {
      return false;
    }
    return [["logs", 16], ["halfLogs", 15]].every(([key, limit]) =>
      record[key] == null || (Array.isArray(record[key]) && record[key].length <= limit &&
        record[key].every(log => log == null || validFields(log, ["time", "temp", "ror", "gas", "damper"]))));
  }

  function validData(data) {
    return isObject(data) && Array.isArray(data.records) && data.records.every(validRecord) &&
      unique(data.records, record => record.id) && Array.isArray(data.folders) &&
      data.folders.every(folder => isObject(folder) && validId(folder.id) &&
        typeof folder.name === "string" && folder.name.trim() && Array.isArray(folder.ids) &&
        folder.ids.every(validId)) && unique(data.folders, folder => folder.id);
  }

  function readLocal() {
    const historyRaw = localStorage.getItem(historyKey);
    const foldersRaw = localStorage.getItem(folderKey);
    const data = {
      records: JSON.parse(historyRaw ?? "[]"),
      folders: JSON.parse(foldersRaw ?? "[]")
    };
    if (!validData(data)) throw new Error("保存済みデータの形式を確認できませんでした。");
    return { ...data, historyRaw, foldersRaw };
  }

  function differences(local, incoming) {
    const rows = [];
    const compare = (label, left, right) => {
      const before = String(left ?? "");
      const after = String(right ?? "");
      if (before !== after) rows.push([label, before, after]);
    };
    for (const [section, fields] of sections) {
      for (const [key, label] of fields) compare(label, local[section]?.[key], incoming[section]?.[key]);
    }
    for (const [key, label] of events) {
      compare(label + " 時間", local.events?.[key]?.time, incoming.events?.[key]?.time);
      compare(label + " 温度", local.events?.[key]?.temp, incoming.events?.[key]?.temp);
    }
    for (const [series, seconds, limit] of [["logs", "00", 16], ["halfLogs", "30", 15]]) {
      for (let minute = 0; minute < limit; minute++) {
        const time = minute + ":" + seconds + " ";
        const before = local[series]?.[minute];
        const after = incoming[series]?.[minute];
        compare(time + "温度", before?.temp, after?.temp);
        if (series === "logs") {
          compare(time + "ガス圧", before?.gas, after?.gas);
          compare(time + "ダンパー", before?.damper, after?.damper);
        }
      }
    }
    compare("焙煎メモ", local.memo, incoming.memo);
    return rows;
  }

  function mergeFolders(local, incoming, records) {
    const recordIds = new Set(records.map(record => record.id));
    const ids = new Set(local.concat(incoming).map(folder => folder.id));
    const used = new Set();
    const folders = new Map();
    let suffix = 1;
    for (const folder of local.concat(incoming)) {
      const name = folder.name.normalize("NFKC").trim().toLowerCase();
      if (!folders.has(name)) {
        let id = folder.id;
        if (used.has(id)) {
          do { id = "restored-" + suffix++; } while (ids.has(id));
        }
        used.add(id);
        folders.set(name, { id, name: folder.name, ids: new Set() });
      }
      const group = folders.get(name);
      folder.ids.forEach(id => {
        if (recordIds.has(id)) group.ids.add(id);
      });
    }
    return Array.from(folders.values(), folder => ({ ...folder, ids: [...folder.ids] }));
  }

  function saveMerge(before, records, folders) {
    const changes = [
      [historyKey, before.historyRaw, records],
      [folderKey, before.foldersRaw, folders]
    ].filter(([, previous, value]) => (previous ?? "[]") !== JSON.stringify(value));
    const written = [];
    try {
      for (const [key, previous, value] of changes) {
        localStorage.setItem(key, JSON.stringify(value));
        written.push([key, previous]);
      }
    } catch (error) {
      for (const [key, previous] of written.reverse()) {
        if (previous === null) localStorage.removeItem(key);
        else localStorage.setItem(key, previous);
      }
      throw error;
    }
  }

  function node(tag, text) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function recordDate(record) {
    const raw = record.savedAt || record.updatedAt;
    const date = new Date(raw);
    return raw && Number.isFinite(date.getTime()) ? date.toLocaleString("ja-JP") : "保存日時不明";
  }

  function showConflict(conflict, index) {
    const group = node("fieldset");
    const { local, incoming, rows } = conflict;
    const title = [local.basic.roastDate, local.bean.country, local.bean.farm].filter(Boolean).join(" / ");
    group.append(node("legend", title || "焙煎記録 " + (index + 1)));
    const choices = node("div");
    choices.className = "backup-choices";
    for (const [value, label, record] of [
      ["local", "この端末の記録を残す", local],
      ["incoming", "ファイルの記録を残す", incoming]
    ]) {
      const choice = node("label");
      const radio = node("input");
      radio.type = "radio";
      radio.name = "backup-choice-" + index;
      radio.value = value;
      radio.required = true;
      const details = node("span");
      details.append(node("strong", label), node("small", recordDate(record)));
      choice.append(radio, details);
      choices.append(choice);
    }
    const table = node("table");
    table.setAttribute("aria-label", "変更された項目");
    const header = table.createTHead().insertRow();
    for (const label of ["項目", "この端末", "ファイル"]) {
      const th = node("th", label);
      th.scope = "col";
      header.append(th);
    }
    const body = table.createTBody();
    for (const [label, localValue, importedValue] of rows) {
      const row = body.insertRow();
      const th = node("th", label);
      th.scope = "row";
      row.append(th);
      row.insertCell().textContent = localValue || "未入力";
      row.insertCell().textContent = importedValue || "未入力";
    }
    group.append(choices, table);
    return group;
  }

  const tools = document.querySelector("[data-backup-tools]");
  if (!tools) return;
  const open = node("button", "バックアップ");
  open.type = "button";
  const status = node("span");
  status.setAttribute("role", "status");
  tools.append(open, status);

  const dialog = node("dialog");
  dialog.id = "roastBackupDialog";
  dialog.setAttribute("aria-labelledby", "roastBackupTitle");
  dialog.innerHTML = `
    <h2 id="roastBackupTitle">バックアップ・復元</h2>
    <p>保存済みの焙煎履歴とフォルダをまとめて別の端末へ移せます。下書きは対象外です。</p>
    <div class="backup-actions">
      <button type="button" data-backup-export>書き出す</button>
      <button type="button" data-backup-select>読み込む</button>
      <input type="file" accept=".json,application/json" aria-label="バックアップファイル" hidden>
    </div>
    <p role="status" data-backup-message></p>
    <form hidden>
      <p data-backup-summary></p>
      <div data-backup-conflicts></div>
      <button type="submit" class="primary">履歴に統合する</button>
    </form>
    <button type="button" data-backup-close>閉じる</button>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const fileInput = find("input[type=file]");
  const message = find("[data-backup-message]");
  const form = find("form");
  let review;
  let fileRead = 0;

  function resetReview() {
    review = null;
    form.hidden = true;
    find("[data-backup-summary]").textContent = "";
    find("[data-backup-conflicts]").replaceChildren();
  }

  open.addEventListener("click", () => {
    status.textContent = "";
    message.textContent = "";
    resetReview();
    dialog.showModal();
  });
  find("[data-backup-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    fileRead++;
    resetReview();
  });

  find("[data-backup-export]").addEventListener("click", () => {
    try {
      const { records, folders } = readLocal();
      const now = new Date();
      const data = { format, version: 1, exportedAt: now.toISOString(), records, folders };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = node("a");
      link.href = url;
      link.download = "elf-roast-backup-" + now.toISOString().slice(0, 10) + ".json";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      message.textContent = "焙煎記録 " + records.length + "件とフォルダ " + folders.length + "件を書き出しました。";
    } catch {
      message.textContent = "バックアップを書き出せませんでした。ブラウザの保存データを確認してください。";
    }
  });

  find("[data-backup-select]").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    const read = ++fileRead;
    resetReview();
    message.textContent = "読み込み中…";
    try {
      const backup = JSON.parse(await file.text());
      if (read !== fileRead || !dialog.open) return;
      if (backup?.format !== format || backup.version !== 1 || !validData(backup)) {
        message.textContent = "対応するELF Roast Recordのバックアップファイルを選んでください。";
        return;
      }
      prepareReview(backup);
      message.textContent = "";
    } catch {
      if (read === fileRead && dialog.open) message.textContent = "ファイルまたは保存済みデータを読み込めませんでした。";
    }
  });

  function prepareReview(backup) {
    const before = readLocal();
    const existing = new Map(before.records.map(record => [record.id, record]));
    const additions = [];
    const conflicts = [];
    let identical = 0;
    for (const incoming of backup.records) {
      const local = existing.get(incoming.id);
      if (!local) {
        additions.push(incoming);
        continue;
      }
      const rows = differences(local, incoming);
      if (rows.length) conflicts.push({ local, incoming, rows });
      else identical++;
    }
    review = { backup, before, additions, conflicts };
    find("[data-backup-summary]").textContent =
      `新規 ${additions.length}件、同じ内容 ${identical}件、選択が必要 ${conflicts.length}件。ファイル内のフォルダ ${backup.folders.length}件。`;
    const groups = document.createDocumentFragment();
    conflicts.forEach((conflict, index) => groups.append(showConflict(conflict, index)));
    find("[data-backup-conflicts]").replaceChildren(groups);
    form.hidden = false;
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!review) return;
    const { backup, before, additions, conflicts } = review;
    try {
      if (before.historyRaw !== localStorage.getItem(historyKey) ||
          before.foldersRaw !== localStorage.getItem(folderKey)) {
        prepareReview(backup);
        message.textContent = "読み込み中に履歴またはフォルダが更新されました。統合内容を確認し直してください。";
        return;
      }
      const choices = new FormData(form);
      const replacements = new Map();
      conflicts.forEach(({ incoming }, index) => {
        if (choices.get("backup-choice-" + index) === "incoming") replacements.set(incoming.id, incoming);
      });
      const records = additions.concat(before.records.map(record => replacements.get(record.id) ?? record));
      const folders = mergeFolders(before.folders, backup.folders, records);
      saveMerge(before, records, folders);
      dialog.close();
      status.textContent = `新規 ${additions.length}件、更新 ${replacements.size}件。統合後のフォルダ ${folders.length}件。`;
      window.dispatchEvent(new CustomEvent("roastbackuprestore", { detail: { replacedIds: [...replacements.keys()] } }));
    } catch {
      message.textContent = "統合を保存できませんでした。ブラウザの空き容量を確認してください。";
    }
  });
})();
