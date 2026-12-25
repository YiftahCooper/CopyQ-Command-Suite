/* request and CopyQSetupPlan are supplied by the PowerShell host. No history API. */
(function () {
    // Normalize physical INI line endings before re-import. On Windows, a CR
    // before a multiline Command closing quote can otherwise become script data.
    // Intentional carriage returns in fields are escaped by exportCommands;
    // physical CRs here are Windows INI formatting, including the one before '"'.
    function native(items) { return str(exportCommands(items)).replace(/\r/g, ''); }
    // CopyQ removes the indentation added by exportCommands only when a script
    // starts with text. Undo it here for one that starts with an empty line.
    function fromNative(text) {
        var items = importCommands(text);
        items.forEach(function (c) { ['cmd', 'matchCmd'].forEach(function (key) {
            if (c[key].charAt(0) === '\n') c[key] = c[key].substring(1).replace(/\n    /g, '\n');
        }); });
        if (native(items) !== text) throw new Error('COMMAND_ROUNDTRIP_UNSTABLE');
        return items;
    }
    function snapshot() {
        var current = commands();
        var identities = CopyQSetupPlan.commandIdentities(current);
        return { native: native(current), inventory: current.map(function (c, index) {
            return { id: identities[index], name: c.name, enabled: c.enable !== false, globalOn: c.isGlobalShortcut !== false,
                local: (c.shortcuts || []).filter(String), global: (c.globalShortcuts || []).filter(String) };
        }) };
    }
    function packaged(entry) {
        var parsed = importCommands(entry.ini);
        if (parsed.length !== 1 || parsed[0].internalId !== entry.id) throw new Error('PACKAGE_IDENTITY_INVALID');
        return parsed[0];
    }
    // For comparing one command with the package. A Git copy with Windows line
    // endings used to leave carriage returns inside scripts, where they do nothing.
    function serialize(c) {
        var copy = {};
        Object.keys(c).forEach(function (key) { copy[key] = c[key]; });
        ['cmd', 'matchCmd'].forEach(function (key) { copy[key] = String(copy[key] || '').replace(/\r/g, ''); });
        return native([copy]);
    }
    if (request.action === 'snapshot') {
        var state = snapshot();
        if (request.catalog) state.status = CopyQSetupPlan.status(commands(), request.catalog.map(packaged), serialize);
        return JSON.stringify(state);
    }
    if (request.action === 'helpers') {
        var verifiedCommands = commands();
        if (native(verifiedCommands) !== request.expected) throw new Error('COMMAND_STATE_CHANGED');
        var results = [];
        verifiedCommands.forEach(function (c) {
            if (request.ids.indexOf(c.internalId) < 0) return;
            var marker = '  return api;\n}());';
            var index = c.cmd.indexOf(marker);
            if (index < 0) return;
            var source = c.cmd.replace(/^copyq:\s*/, '');
            index = source.indexOf(marker);
            var core = (function () { eval(source.substring(0,index + marker.length)); return CopyQCore; }());
            var passed = true, exercised = false;
            if (core.inspectClipboard) { exercised=true; passed=core.inspectClipboard({text:'ghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',formats:[]}).action==='ignored'; }
            if (core.route) { exercised=true; passed=passed && core.route({text:'https://example.org/',formats:[]}).action==='url'; }
            if (core.titleCase) { exercised=true; passed=passed && core.titleCase('hello world')==='Hello World'; }
            if (core.validateRegex) { exercised=true; passed=passed && !core.validateRegex('[').ok; }
            if (core.isMarkdown) { exercised=true; passed=passed && core.isMarkdown('# A heading'); }
            if (exercised) results.push({id:c.internalId,passed:!!passed});
        });
        return JSON.stringify(results);
    }
    if (request.action === 'preview') {
        var ids = CopyQSetupPlan.expandSelection(request.ids, request.catalog.map(function (c) { return c.id; }));
        var chosen = [];
        request.catalog.forEach(function (entry) { if (ids.indexOf(entry.id) >= 0) chosen.push(packaged(entry)); });
        var plan = CopyQSetupPlan.plan(commands(), chosen, serialize, request.shortcuts || {}, request.retired || []);
        var candidate = native(plan.commands); delete plan.commands;
        plan.before = native(commands());
        // Refuse during review unless both installing and rolling back are exact.
        fromNative(plan.before); fromNative(candidate);
        plan.candidate = candidate; plan.selected = ids;
        return JSON.stringify(plan);
    }
    if (request.action === 'apply') {
        if (native(commands()) !== request.expected) throw new Error('COMMAND_STATE_CHANGED');
        setCommands(fromNative(request.candidate));
        return JSON.stringify(snapshot());
    }
    throw new Error('UNKNOWN_SETUP_ACTION');
}());
