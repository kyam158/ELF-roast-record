(() => {
  "use strict";

  const pageWidth = 297;
  const pageHeight = 210;
  const pixelsPerMm = 8;
  const green = "#234b36";
  const ink = "#17201b";
  const rule = "#aebcb4";

  function pageCanvas() {
    const canvas = document.createElement("canvas");
    canvas.width = pageWidth * pixelsPerMm;
    canvas.height = pageHeight * pixelsPerMm;
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.scale(pixelsPerMm, pixelsPerMm);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, pageWidth, pageHeight);
    ctx.lineWidth = 0.22;
    ctx.textBaseline = "middle";
    return ctx;
  }

  function text(ctx, value, x, y, size, { bold = false, color = ink, width } = {}) {
    ctx.font = `${bold ? "700" : "400"} ${size}px -apple-system, "Hiragino Sans", sans-serif`;
    ctx.fillStyle = color;
    let label = String(value ?? "");
    if (width && ctx.measureText(label).width > width) {
      const chars = Array.from(label);
      while (chars.length && ctx.measureText(chars.join("") + "…").width > width) chars.pop();
      label = chars.join("") + "…";
    }
    ctx.fillText(label, x, y);
  }

  function outline(ctx, x, y, width, height, color = rule) {
    ctx.strokeStyle = color;
    ctx.strokeRect(x, y, width, height);
  }

  function values(selector, parent) {
    return Array.from(parent.querySelectorAll(selector), element => element.textContent.trim());
  }

  function header(ctx, sheet, page) {
    outline(ctx, 8, 8, 281, 14, green);
    const logo = sheet.querySelector(".brand img");
    if (logo?.complete && logo.naturalWidth) {
      const width = Math.min(12, 8 * logo.naturalWidth / logo.naturalHeight);
      const height = width * logo.naturalHeight / logo.naturalWidth;
      ctx.drawImage(logo, 11, 15 - height / 2, width, height);
    }
    text(ctx, "ELF Roast Record", 26, 13, 5.8, { bold: true });
    text(ctx, sheet.querySelector(".brand p").textContent, 26, 18.4, 3, { bold: true, color: green, width: 215 });
    text(ctx, page + " / 2", 274, 13, 3, { bold: true, color: green });
  }

  function panel(ctx, title, x, y, width, height) {
    outline(ctx, x, y, width, height);
    text(ctx, title, x + 2, y + 3.5, 3.4, { bold: true, color: green });
  }

  function info(ctx, section, x, width, columns) {
    panel(ctx, section.querySelector("h2").textContent, x, 24, width, 25);
    const fields = Array.from(section.querySelectorAll(".line-field"), field =>
      values("span, b, em", field));
    const weather = section.querySelector(".weather-row");
    if (weather) {
      fields.splice(1, 0, ["天気", values("label", weather).find(label => label.startsWith("✓"))?.slice(1) ?? ""]);
    }
    const columnWidth = (width - 4) / columns;
    fields.forEach(([label, value, unit], index) => {
      const left = x + 2 + (index % columns) * columnWidth;
      const y = 33 + Math.floor(index / columns) * 5.6;
      text(ctx, label, left, y, 2.9, { bold: true });
      const offset = ctx.measureText(label).width + 1.5;
      text(ctx, value && unit ? value + " " + unit : value, left + offset, y, 3, { width: columnWidth - offset - 1 });
    });
  }

  function table(ctx, element, x, y, width, rowHeight, fractions) {
    Array.from(element.rows).forEach((row, rowIndex) => {
      const top = y + rowIndex * rowHeight;
      if (!rowIndex) {
        ctx.fillStyle = "#eef4f0";
        ctx.fillRect(x, top, width, rowHeight);
      }
      let left = x;
      Array.from(row.cells).forEach((cell, column) => {
        const cellWidth = width * fractions[column];
        outline(ctx, left, top, cellWidth, rowHeight);
        text(ctx, cell.textContent.trim(), left + 1.2, top + rowHeight / 2, 2.8,
          { width: cellWidth - 2.4, bold: !rowIndex, color: rowIndex ? ink : green });
        left += cellWidth;
      });
    });
  }

  function memo(ctx, sheet) {
    panel(ctx, "焙煎メモ", 8, 161, 281, 41);
    ctx.font = '3px -apple-system, "Hiragino Sans", sans-serif';
    const lines = [];
    const value = sheet.querySelector(".memo-lines").textContent;
    for (const paragraph of value.split(/\r?\n/)) {
      let line = "";
      for (const char of paragraph) {
        if (line && ctx.measureText(line + char).width > 275) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
      lines.push(line);
    }
    const printable = lines.slice(0, 9);
    if (lines.length > printable.length) printable[8] = "…（焙煎メモ全文は画面で確認できます）";
    printable.forEach((line, i) => text(ctx, line, 10, 170 + i * 3.7, 3, { color: "#000" }));
  }

  function recordPage(sheet) {
    const ctx = pageCanvas();
    header(ctx, sheet, 1);
    const [basic, beans, charge] = sheet.querySelectorAll(".top-grid .panel");
    info(ctx, basic, 8, 65, 1);
    info(ctx, beans, 75, 119, 2);
    info(ctx, charge, 196, 93, 2);
    const [events, phases] = sheet.querySelectorAll(".event-phase-grid .panel");
    panel(ctx, "イベント", 8, 51, 175, 28);
    panel(ctx, "フェーズ", 185, 51, 104, 28);
    table(ctx, events.querySelector("table"), 10, 57, 171, 4, [0.42, 0.29, 0.29]);
    table(ctx, phases.querySelector("table"), 187, 57, 100, 4, [0.40, 0.30, 0.30]);
    panel(ctx, "30秒ごとの温度ログ", 8, 81, 281, 78);
    sheet.querySelectorAll(".log-grid table").forEach((item, i) => {
      table(ctx, item, 10 + i * 140, 87, 137, 4.1, [0.16, 0.21, 0.21, 0.21, 0.21]);
    });
    memo(ctx, sheet);
    return ctx.canvas;
  }

  function profilePage(sheet) {
    const ctx = pageCanvas();
    header(ctx, sheet, 2);
    text(ctx, "焙煎プロファイル", 8, 29, 4.3, { bold: true, color: green });
    const legend = [["温度（℃）", 215, green, []], ["ROR（℃/min）", 249, "#7b6a56", [2, 1.4]]];
    for (const [label, x, color, dash] of legend) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(x, 29);
      ctx.lineTo(x + 8, 29);
      ctx.stroke();
      ctx.restore();
      text(ctx, label, x + 10, 29, 3);
    }
    const plot = sheet.querySelector(".profile-plot");
    const chart = plot.querySelector("canvas");
    if (plot.classList.contains("has-data")) {
      ctx.drawImage(chart, 8, 36, 281, 140.5);
    } else {
      text(ctx, plot.querySelector("p").textContent, 12, 52, 3.4);
    }
    sheet.querySelectorAll(".profile-events > div").forEach((event, i) => {
      const x = 8 + i * 70.25;
      outline(ctx, x, 182, 70.25, 15);
      const label = event.querySelector("strong").textContent;
      text(ctx, label, x + 2, 187, 3, { bold: true, color: green });
      text(ctx, event.textContent.slice(label.length).trim(), x + 2, 192.5, 3, { width: 66 });
    });
    return ctx.canvas;
  }

  function printPdf(canvases) {
    // Each image is placed on its own A4 landscape MediaBox, independent of HTML pagination.
    const width = (pageWidth * 72 / 25.4).toFixed(3);
    const height = (pageHeight * 72 / 25.4).toFixed(3);
    const parts = [];
    const offsets = [0];
    let length = 0;
    function append(content) {
      parts.push(content);
      length += content.length;
    }
    function object(value, stream) {
      offsets.push(length);
      append(offsets.length - 1 + " 0 obj\n" + value);
      if (stream !== undefined) {
        append("\nstream\n");
        append(stream);
        append("\nendstream");
      }
      append("\nendobj\n");
    }
    append("%PDF-1.4\n");
    object("<< /Type /Catalog /Pages 2 0 R >>");
    object("<< /Type /Pages /Count 2 /Kids [3 0 R 6 0 R] >>");
    canvases.forEach((canvas, index) => {
      const pageId = 3 + index * 3;
      const data = atob(canvas.toDataURL("image/jpeg", 0.96).split(",")[1]);
      const jpeg = Uint8Array.from(data, char => char.charCodeAt(0));
      const paint = `q ${width} 0 0 ${height} 0 0 cm /Sheet Do Q`;
      object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Sheet ${pageId + 2} 0 R >> >> /Contents ${pageId + 1} 0 R >>`);
      object(`<< /Length ${paint.length} >>`, paint);
      object(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
    });
    const xref = length;
    append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    offsets.slice(1).forEach(offset => append(String(offset).padStart(10, "0") + " 00000 n \n"));
    append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: "application/pdf" });
  }

  window.createRoastPdf = (sheet, profile) => printPdf([recordPage(sheet), profilePage(profile)]);
})();
