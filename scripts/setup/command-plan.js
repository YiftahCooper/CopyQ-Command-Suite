/* ES5: used directly by CopyQ and by Node tests. Native objects are retained. */
var CopyQSetupPlan = (function () {
    'use strict';
    var ROUTER = 'canonical.dispatcher', SECRET = 'canonical.secret-protection';
    function expandSelection(ids, known) {
        var result = [];
        function add(id) {
            if (known.indexOf(id) < 0) throw new Error('UNKNOWN_COMMAND');
            if (result.indexOf(id) < 0) result.push(id);
        }
        ids.forEach(add);
        if (result.indexOf('canonical.undo-delete') >= 0 || result.indexOf('canonical.undoable-delete-listener') >= 0) {
            add('canonical.undo-delete'); add('canonical.undoable-delete-listener');
        }
        if (result.indexOf('canonical.show-frequent') >= 0) add(ROUTER);
        if (result.indexOf(ROUTER) >= 0 && result.indexOf(SECRET) >= 0) throw new Error('PROTECTION_CONFLICT');
        return result;
    }
    function list(value) { return (Array.isArray(value) ? value : [value]).filter(function (x) { return !!x; }); }
    function shortcutKey(value) { return String(value).replace(/\s/g,'').toLowerCase(); }
    function sameShortcuts(a, b) { return list(a).map(shortcutKey).join(' ') === list(b).map(shortcutKey).join(' '); }
    function sameText(a, b) { return JSON.stringify(list(a)) === JSON.stringify(list(b)); }
    // Read-only compatibility for the original companion wrappers. Matching the
    // complete known wrapper avoids adopting a same-name custom transformation.
    function commandIdentity(c) {
        if (c.internalId) return c.internalId;
        if (c.automatic || c.isScript || c.isGlobalShortcut === false) return '';
        var legacy = [
            ['Moonlander: Smart Title Case', 'smartTitleCase', 'f13', 'moonlander.smart-title', '\\{\\s*\\}'],
            ['Moonlander: Cycle Case', 'cycleCase', 'f19', 'moonlander.cycle-case', '\\{\\s*reselect\\s*:\\s*true\\s*\\}'],
            ['Moonlander: Transplant Hebrew-English', 'transplantHebrewEnglish', 'f22', 'moonlander.hebrew-layout', '\\{\\s*\\}']
        ];
        var shortcuts = list(c.globalShortcuts), i, rule, pattern;
        if (shortcuts.length !== 1) return '';
        for (i = 0; i < legacy.length; i += 1) {
            rule = legacy[i];
            if (c.name !== rule[0] || String(shortcuts[0]).toLowerCase() !== rule[2]) continue;
            pattern = new RegExp('^copyq:\\s*source\\(([' + "'\"" + '])([^' + "'\"" + '\\r\\n]+/MoonlanderTextTools)/transformations\\.js\\1\\);\\s*' +
                'source\\(\\1\\2/transaction\\.js\\1\\);\\s*MoonlanderTransaction\\.runTransaction\\(\\s*MoonlanderTransforms\\.' + rule[1] + '\\s*,\\s*' + rule[4] +
                '\\s*,\\s*MoonlanderTransaction\\.createCopyQAdapter\\(\\1\\2/Moonlander\\.Reselect\\.exe\\1\\)\\s*\\);?\\s*$');
            if (pattern.test(String(c.cmd || ''))) return rule[3];
        }
        return '';
    }
    function commandIdentities(items) {
        var seen = {};
        return items.map(function (c) {
            var id = commandIdentity(c);
            if (/^moonlander\./.test(id)) {
                if (seen[id]) throw new Error('DUPLICATE_IDENTITY');
                seen[id] = true;
            }
            return id;
        });
    }
    function byIdentity(existing) {
        var ids = commandIdentities(existing), installed = {};
        existing.forEach(function (c, index) { var id = ids[index]; if (id && !installed[id]) installed[id] = c; });
        return installed;
    }
    // An update keeps the user's shortcuts and whatever they switched off.
    function keepChoices(original, installed, o) {
        var id = original.internalId, old = installed[id], changes = {}, c = original, disabled = false, globalOff = false;
        var alternative = installed[id === ROUTER ? SECRET : (id === SECRET ? ROUTER : '')];
        // Even when only the spelling differs: CopyQ writes F13 as f13.
        if (!o && old && !(sameText(old.shortcuts, c.shortcuts) && sameText(old.globalShortcuts, c.globalShortcuts))) {
            o = { local: list(old.shortcuts), global: list(old.globalShortcuts) };
        }
        if (o) { changes.shortcuts = o.local; changes.globalShortcuts = o.global; changes.isGlobalShortcut = o.global.length > 0; }
        // Replacing the active protection must not leave the user with none.
        if (old && old.enable === false && !(alternative && alternative.enable !== false)) {
            changes.enable = false; disabled = true;
        }
        if (old && old.isGlobalShortcut === false && list(old.globalShortcuts).length &&
                sameShortcuts(old.globalShortcuts, o ? o.global : c.globalShortcuts)) {
            changes.isGlobalShortcut = false; globalOff = true;
        }
        if (Object.keys(changes).length) {
            c = {};
            [original, changes].forEach(function (from) { Object.keys(from).forEach(function (key) { c[key] = from[key]; }); });
        }
        return { command: c, disabled: disabled, globalOff: globalOff };
    }
    // For each suite command in CopyQ: 'current', or 'update' if installing it
    // again would change it.
    function status(existing, catalog, serialize) {
        var installed = byIdentity(existing), result = {};
        catalog.forEach(function (original) {
            var id = original.internalId, old = installed[id];
            if (!old) return;
            var same = serialize(old) === serialize(keepChoices(original, installed).command);
            var misplaced = (id === ROUTER || id === SECRET) && existing[0] !== old;
            result[id] = same && !misplaced ? 'current' : 'update';
        });
        return result;
    }
    // `retired` holds identities the suite no longer has, to be removed.
    function plan(existing, chosen, serialize, overrides, retired) {
        var selected = {}, seen = {}, added = [], updated = [], unchanged = [], replaced = [], removed = [];
        var existingIds = commandIdentities(existing), installed = byIdentity(existing), keptDisabled = [], keptGlobalOff = [];
        chosen = chosen.map(function (original) {
            var kept = keepChoices(original, installed, overrides[original.internalId]), c = kept.command;
            if (kept.disabled) keptDisabled.push(c.internalId);
            if (kept.globalOff) keptGlobalOff.push(c.internalId);
            if (!c.internalId || selected[c.internalId]) throw new Error('DUPLICATE_IDENTITY');
            selected[c.internalId] = c; return c;
        });
        if (selected[ROUTER] && selected[SECRET]) throw new Error('PROTECTION_CONFLICT');
        var output = [], protection = selected[ROUTER] || selected[SECRET];
        existing.forEach(function (c, index) {
            var id = existingIds[index];
            if (protection && (id === ROUTER || id === SECRET) && id !== protection.internalId) {
                replaced.push(id); return;
            }
            if (id && (retired || []).indexOf(id) >= 0) { removed.push(id); return; }
            if (selected[id]) {
                if (seen[id]) throw new Error('DUPLICATE_IDENTITY');
                seen[id] = true;
                var same = serialize(c) === serialize(selected[id]), next = same ? c : selected[id];
                (same ? unchanged : updated).push(id);
                if (protection && id === protection.internalId) protection = next; else output.push(next);
            } else {
                chosen.forEach(function (n) { if (c.name === n.name) throw new Error('NAME_CONFLICT'); });
                output.push(c);
            }
        });
        chosen.forEach(function (c) {
            if (!seen[c.internalId]) { added.push(c.internalId); if (c !== protection) output.push(c); }
        });
        if (protection) output.unshift(protection);
        var shortcutOwners = {};
        output.forEach(function (c) {
            if (c.enable === false) return;
            ['shortcuts', 'globalShortcuts'].forEach(function (kind) {
                if (kind === 'globalShortcuts' && c.isGlobalShortcut === false) return;
                list(c[kind]).forEach(function (shortcut) {
                    var key = kind + ':' + shortcutKey(shortcut), prior = shortcutOwners[key];
                    if (prior && prior !== c && (selected[c.internalId] || selected[prior.internalId])) {
                        throw new Error('SHORTCUT_CONFLICT: ' + shortcut + ' is used by "' + prior.name + '" and "' + c.name + '"');
                    }
                    shortcutOwners[key] = c;
                });
            });
        });
        return { commands: output, added: added, updated: updated, unchanged: unchanged,
            replacedProtection: replaced, removed: removed, keptDisabled: keptDisabled, keptGlobalOff: keptGlobalOff, preserved: output.length - chosen.length,
            needsRestart: added.indexOf('canonical.undoable-delete-listener') >= 0 || updated.indexOf('canonical.undoable-delete-listener') >= 0 };
    }
    return { expandSelection: expandSelection, plan: plan, status: status, commandIdentities: commandIdentities };
}());
if (typeof module !== 'undefined') module.exports = CopyQSetupPlan;
