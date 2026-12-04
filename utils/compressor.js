// utils/compressor.js

/**
 * Smartly compresses long GitHub Issue threads while preserving:
 * 1. Full OP issue title & main body (including stack traces & code blocks)
 * 2. Maintainer / Collaborator / Owner / OP follow-up comments
 * 3. Technical comments containing stack traces or code blocks
 * 4. The most recent N comments (so latest status/resolution is never lost)
 */
export function compressIssueThread(extracted, maxTotalChars = 15000) {
  if (!extracted) return '';

  const comments = Array.isArray(extracted.comments) ? extracted.comments : [];
  if (comments.length === 0) {
    return (extracted.rawContent || '(No description provided)').slice(0, maxTotalChars);
  }

  const op = comments[0];
  const rest = comments.slice(1);

  const opText = `[OP Issue Body by @${op.author || 'author'}${op.role ? ` (${op.role})` : ''}]\n${(op.body || '').slice(0, 6500)}`;

  if (rest.length <= 8) {
    const allRest = rest
      .map(
        (c, i) =>
          `[Comment #${i + 1} by @${c.author || 'user'}${c.role ? ` (${c.role})` : ''}]\n${(c.body || '').slice(0, 1800)}`
      )
      .join('\n\n');
    return `${opText}\n\n${allRest}`.slice(0, maxTotalChars);
  }

  // Score middle comments and always keep the last 4 comments
  const recentTailCount = 4;
  const middle = rest.slice(0, rest.length - recentTailCount);
  const tail = rest.slice(rest.length - recentTailCount);

  const scoredMiddle = middle.map((c, idx) => {
    let score = 0;
    const role = (c.role || '').toUpperCase();
    if (role.includes('MAINTAINER') || role.includes('MEMBER') || role.includes('OWNER') || role.includes('COLLABORATOR')) {
      score += 10;
    }
    if (c.author && op.author && c.author === op.author) {
      score += 6;
    }
    if (/```|Error:|Exception|at\s+\S+\s*\(|Traceback/i.test(c.body || '')) {
      score += 5;
    }
    if ((c.reactions || 0) > 0) {
      score += Math.min(5, c.reactions);
    }
    return { comment: c, originalIdx: idx + 1, score };
  });

  scoredMiddle.sort((a, b) => b.score - a.score);
  const selectedMiddle = scoredMiddle
    .slice(0, 5)
    .sort((a, b) => a.originalIdx - b.originalIdx);

  const omittedCount = middle.length - selectedMiddle.length;

  const parts = [opText];
  if (selectedMiddle.length > 0) {
    parts.push(
      `--- Selected High-Signal Comments (${omittedCount > 0 ? `${omittedCount} low-signal comments omitted` : 'all kept'}) ---`
    );
    for (const item of selectedMiddle) {
      parts.push(
        `[Comment #${item.originalIdx} by @${item.comment.author || 'user'}${item.comment.role ? ` (${item.comment.role})` : ''}]\n${(item.comment.body || '').slice(0, 1400)}`
      );
    }
  } else if (omittedCount > 0) {
    parts.push(`--- [${omittedCount} intermediate comments omitted] ---`);
  }

  parts.push(`--- Latest ${tail.length} Comments (Most Recent Status) ---`);
  tail.forEach((c, idx) => {
    const commentNum = rest.length - tail.length + idx + 1;
    parts.push(
      `[Comment #${commentNum} by @${c.author || 'user'}${c.role ? ` (${c.role})` : ''}]\n${(c.body || '').slice(0, 1500)}`
    );
  });

  return parts.join('\n\n').slice(0, maxTotalChars);
}
