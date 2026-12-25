"use strict";

const { copyq } = require("./command-source");

// Inserting into a full tab makes CopyQ drop the last unpinned item without
// telling anybody. Remember that item, so that Undo never loses one.
function insertKept(row, item) {
  var count = size(); var last = count - 1; var oldest = null;
  while (last >= 0) {
    oldest = getItem(last);
    if (!Object.prototype.hasOwnProperty.call(oldest, 'application/x-copyq-item-pinned')) break;
    oldest = null; last -= 1;
  }
  insert(row, item);
  if (oldest && size() === count) {
    displaced.unshift({ item: oldest, row: last, restored: Object.prototype.hasOwnProperty.call(oldest, RESTORE_BATCH_MIME) });
    delete oldest[RESTORE_BATCH_MIME];
  }
}
// They go below everything else in the trash, as one deletion of their own, so
// that the next Undo still brings back what the user deleted before.
function trashDisplaced(sourceTab) {
  var now = new Date();
  if (!displaced.length) return;
  tab(TRASH_TAB);
  displaced.forEach(function (entry, index) {
    entry.item[SOURCE_TAB_MIME] = sourceTab; entry.item[SOURCE_ROW_MIME] = String(displaced[0].row + index);
    entry.item[BATCH_MIME] = now.getTime() + ':displaced'; entry.item[DELETED_AT_MIME] = now.toISOString();
    // Its copies are still counted, so bringing it back must not add them again.
    if (sourceTab === 'Frequent') entry.item[FREQ_COUNT_MIME] = '0';
    insert(size(), entry.item);
  });
  notification('.id', 'undo-delete', '.title', 'Undo Delete', '.message', 'The tab was full, so its oldest items went to the trash: ' + displaced.length + '.', '.time', 7000);
}

function undoDeleteBody() {
  return copyq([
    "var TRASH_TAB = '(trash)'; var V3_KEY = 'frequent_usage_counts_v3'; var INTERNAL_REMOVE_KEY = 'copyq_undo_internal_remove'; var SOURCE_TAB_MIME = 'application/x-copyq-trash-source-tab'; var SOURCE_ROW_MIME = 'application/x-copyq-trash-source-row'; var BATCH_MIME = 'application/x-copyq-trash-batch'; var DELETED_AT_MIME = 'application/x-copyq-trash-deleted-at'; var FREQ_KEY_MIME = 'application/x-copyq-user-frequency-key'; var FREQ_COUNT_MIME = 'application/x-copyq-user-frequency-count'; var RESTORE_BATCH_MIME = 'application/x-copyq-undo-restore-batch';",
    "function settingsObject(key, fallback) { try { var value = settings(key); return value ? JSON.parse(value) : fallback; } catch (e) { return fallback; } } function hasTab(name) { var names = tab(); for (var i = 0; i < names.length; i += 1) if (names[i] === name) return true; return false; }",
    "var displaced = [];", insertKept.toString().replace(/\r\n/g, "\n"), trashDisplaced.toString().replace(/\r\n/g, "\n"),
    "if (!hasTab(TRASH_TAB)) { notification('.id', 'undo-delete', '.title', 'Undo Delete', '.message', 'NOTHING_TO_UNDO'); abort(); } tab(TRASH_TAB); if (!size()) { notification('.id', 'undo-delete', '.title', 'Undo Delete', '.message', 'NOTHING_TO_UNDO'); abort(); }",
    "var batch = str(read(BATCH_MIME, 0)); if (!batch) { notification('.id', 'undo-delete', '.title', 'Undo Delete', '.message', 'NOTHING_TO_UNDO'); abort(); } var records = []; var trashRows = []; for (var i = 0; i < size() && str(read(BATCH_MIME, i)) === batch; i += 1) { var item = getItem(i); records.push({ item: item, row: Number(str(item[SOURCE_ROW_MIME]) || 0), tab: str(item[SOURCE_TAB_MIME]) || '&Clipboard', key: str(item[FREQ_KEY_MIME]), saved: Number(str(item[FREQ_COUNT_MIME]) || 0) }); trashRows.push(i); }",
    "records.sort(function (a, b) { return a.row - b.row; }); var oldStateValue = settings(V3_KEY); var state = settingsObject(V3_KEY, { version: 3, counters: {}, clock: 0 }); var targetTab = records.length && hasTab(records[0].tab) ? records[0].tab : '&Clipboard'; var changed = []; var inserted = null; var trashCommitted = false; try { for (i = 0; i < records.length; i += 1) { var record = records[i]; var restoredCount = 0; if (targetTab === 'Frequent' && record.key) { var restored = CopyQCore.restoreFrequency(state, record.key, record.saved); state = restored.state; restoredCount = restored.count; record.item[FREQ_COUNT_MIME] = String(restoredCount); } delete record.item[SOURCE_TAB_MIME]; delete record.item[SOURCE_ROW_MIME]; delete record.item[BATCH_MIME]; delete record.item[DELETED_AT_MIME]; if (targetTab !== 'Frequent') { delete record.item[FREQ_KEY_MIME]; delete record.item[FREQ_COUNT_MIME]; } tab(targetTab); if (targetTab === 'Frequent' && record.key) { var escapedKey = record.key.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&'); var existing = ItemSelection('Frequent').select(new RegExp('^' + escapedKey + '$'), FREQ_KEY_MIME); if (existing.length) { changed.push({ selection: existing, item: existing.itemAtIndex(0), row: existing.rows()[0] }); var current = existing.itemAtIndex(0); current[mimeText] = record.item[mimeText]; current[FREQ_KEY_MIME] = record.key; current[FREQ_COUNT_MIME] = String(restoredCount); existing.setItemAtIndex(0, current); existing.move(0); } else { record.item[RESTORE_BATCH_MIME] = batch; insertKept(Math.min(record.row, size()), record.item); } } else { record.item[RESTORE_BATCH_MIME] = batch; insertKept(Math.min(record.row, size()), record.item); } } var escapedBatch = batch.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&'); inserted = ItemSelection(targetTab).select(new RegExp('^' + escapedBatch + '$'), RESTORE_BATCH_MIME); inserted.setItemsFormat(RESTORE_BATCH_MIME, undefined); settings(V3_KEY, JSON.stringify(state)); settings(INTERNAL_REMOVE_KEY, batch); tab(TRASH_TAB); remove.apply(this, trashRows); trashCommitted = true; settings(INTERNAL_REMOVE_KEY, ''); trashDisplaced(targetTab); tab(targetTab); } catch (error) { if (trashCommitted) { try { settings(INTERNAL_REMOVE_KEY, ''); } catch (guardError) {} try { tab(targetTab); } catch (tabError) {} throw error; } try { var rollbackInserted = inserted; if (!rollbackInserted) { var rollbackPattern = batch.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&'); rollbackInserted = ItemSelection(targetTab).select(new RegExp('^' + rollbackPattern + '$'), RESTORE_BATCH_MIME); } if (rollbackInserted && rollbackInserted.length) { rollbackInserted.setItemsFormat(RESTORE_BATCH_MIME, batch); settings(INTERNAL_REMOVE_KEY, batch); tab(targetTab); remove.apply(this, rollbackInserted.rows()); } tab(targetTab); displaced.forEach(function (entry) { if (!entry.restored) insert(size(), entry.item); }); } catch (removeError) {} settings(INTERNAL_REMOVE_KEY, ''); for (i = changed.length - 1; i >= 0; i -= 1) { try { changed[i].selection.setItemAtIndex(0, changed[i].item); changed[i].selection.move(changed[i].row); } catch (restoreError) {} } settings(V3_KEY, oldStateValue || ''); tab(TRASH_TAB); throw error; }",
  ], ["frequency"]);
}

module.exports = undoDeleteBody;

