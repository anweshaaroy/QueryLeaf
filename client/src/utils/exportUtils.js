function sanitizeFilename(name = 'queryleaf-export') {
  return name.replace(/\.pdf$/i, '').replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '') || 'export';
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportSummaryAsMarkdown(docName, data) {
  if (!data) return;
  const lines = [
    `# ${data.title || docName}`,
    '',
    '## Overview',
    data.overview || '',
    '',
  ];

  if (Array.isArray(data.keyConcepts) && data.keyConcepts.length > 0) {
    lines.push('## Key Concepts');
    for (const c of data.keyConcepts) {
      lines.push(`### ${c.heading} (Page ${c.pageNumber || '?'})`);
      lines.push(c.summary || '');
      lines.push('');
    }
  }

  if (Array.isArray(data.takeaways) && data.takeaways.length > 0) {
    lines.push('## Key Takeaways');
    for (const t of data.takeaways) {
      lines.push(`- ${t}`);
    }
    lines.push('');
  }

  downloadTextFile(`${sanitizeFilename(docName)}_summary.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
}

function escapeCsvCell(val = '') {
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

export function exportFlashcardsAsAnkiCsv(docName, cards = []) {
  if (!Array.isArray(cards) || cards.length === 0) return;
  const header = 'Front,Back,Tags\n';
  const rows = cards.map((card) => {
    const tag = card.pageNumber ? `QueryLeaf Page_${card.pageNumber}` : 'QueryLeaf';
    return `${escapeCsvCell(card.front)},${escapeCsvCell(card.back)},${escapeCsvCell(tag)}`;
  });
  downloadTextFile(
    `${sanitizeFilename(docName)}_flashcards_anki.csv`,
    header + rows.join('\n'),
    'text/csv;charset=utf-8'
  );
}

export function exportChatAsMarkdown(title, messages = []) {
  if (!Array.isArray(messages) || messages.length === 0) return;
  const lines = [`# QueryLeaf Chat Transcript — ${title}`, ''];

  for (const msg of messages) {
    if (msg.isError) continue;
    lines.push(msg.role === 'user' ? '## You' : '## QueryLeaf Assistant');
    lines.push(msg.content || '');
    if (Array.isArray(msg.citations) && msg.citations.length > 0) {
      lines.push('');
      lines.push('**Sources:**');
      for (const c of msg.citations) {
        const prefix = c.fileName ? `${c.fileName} · ` : '';
        lines.push(`- [${prefix}Page ${c.pageNumber}] ${c.snippet}`);
      }
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  downloadTextFile(`${sanitizeFilename(title)}_chat.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
}
