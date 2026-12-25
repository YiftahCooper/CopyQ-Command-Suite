"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const setup = require('../scripts/setup/command-plan');
const router = { internalId:'canonical.dispatcher', name:'Clipboard Router', automatic:true, cmd:'safe' };
const secret = { internalId:'canonical.secret-protection', name:'Secret Protection', automatic:true, cmd:'safe' };
const undo = { internalId:'canonical.undo-delete', name:'Undo', shortcuts:['Ctrl+Z'], cmd:'undo' };
const known = [router.internalId, secret.internalId, undo.internalId, 'canonical.undoable-delete-listener','canonical.show-frequent'];
const serialize = x => JSON.stringify(x);

function legacyMoonlander(name, transform, shortcut, options = '{}') {
  return {name, globalShortcuts:[shortcut], isGlobalShortcut:true, cmd:
    "copyq:\nsource('D:/Tools/MoonlanderTextTools/transformations.js');\n" +
    "source('D:/Tools/MoonlanderTextTools/transaction.js');\n" +
    'MoonlanderTransaction.runTransaction(MoonlanderTransforms.' + transform + ', ' + options +
    ", MoonlanderTransaction.createCopyQAdapter('D:/Tools/MoonlanderTextTools/Moonlander.Reselect.exe'));"};
}
const legacyTitle = legacyMoonlander('Moonlander: Smart Title Case','smartTitleCase','f13');

test('recognizes the three legacy Moonlander identities without changing native objects', () => {
  const commands = [legacyTitle,
    legacyMoonlander('Moonlander: Cycle Case','cycleCase','f19','{reselect: true}'),
    legacyMoonlander('Moonlander: Transplant Hebrew-English','transplantHebrewEnglish','f22')];
  const before = serialize(commands);
  assert.deepEqual(setup.commandIdentities(commands), ['moonlander.smart-title','moonlander.cycle-case','moonlander.hebrew-layout']);
  assert.equal(serialize(commands), before);
});

test('does not adopt Moonlander lookalikes, altered scripts or commands owned by another identity', () => {
  for (const changed of [
    {cmd:'copyq: // MoonlanderTransaction.runTransaction(MoonlanderTransforms.smartTitleCase)'},
    {cmd:legacyTitle.cmd + '\ncopy("different behaviour");'},
    {globalShortcuts:['F19']}, {globalShortcuts:['F13','F12']},
    {automatic:true}, {isScript:true}, {name:'My title command'},
    {cmd:legacyTitle.cmd.replace('smartTitleCase','cycleCase')},
  ]) assert.deepEqual(setup.commandIdentities([{...legacyTitle,...changed}]), ['']);
  assert.deepEqual(setup.commandIdentities([{...legacyTitle,internalId:'user.title'}]), ['user.title']);
});

test('a selected command that is already the same is left exactly as it is', () => {
  const loose = c => serialize({...c,cmd:c.cmd.replace(/\r/g,'')});
  const mine = {...undo,cmd:undo.cmd+'\r'}, guard = {...router,cmd:router.cmd+'\r'};
  const result = setup.plan([guard,mine],[router,undo],loose,{});
  assert.deepEqual(result.unchanged,[router.internalId,undo.internalId]);
  assert.equal(result.commands[0],guard);
  assert.equal(result.commands[1],mine);
});

test('selected legacy Moonlander is updated once while unselected native commands stay untouched', () => {
  const replacement = require('../src/moonlander-commands').buildMoonlanderCommands()[0];
  const custom = {name:'Custom',cmd:'copyq: 1'};
  const unchangedPlan = setup.plan([legacyTitle, custom],[router],serialize,{});
  assert.equal(unchangedPlan.commands[1], legacyTitle);
  const updated = setup.plan([legacyTitle,custom],[replacement],serialize,{});
  assert.deepEqual(updated.added, []);
  assert.deepEqual(updated.updated, ['moonlander.smart-title']);
  assert.equal(updated.commands.length, 2);
  // The shortcut keeps the spelling CopyQ gave it.
  assert.deepEqual(updated.commands[0], {...replacement,shortcuts:[],globalShortcuts:['f13']});
  assert.equal(updated.commands[1], custom);
  assert.equal(legacyTitle.internalId, undefined);
  assert.deepEqual(setup.plan(updated.commands,[replacement],serialize,{}).unchanged, ['moonlander.smart-title']);
});

test('ambiguous legacy Moonlander duplicates refuse discovery and installation', () => {
  const replacement = require('../src/moonlander-commands').buildMoonlanderCommands()[0];
  for (const existing of [[legacyTitle,{...legacyTitle}], [legacyTitle,replacement]]) {
    assert.throws(()=>setup.commandIdentities(existing), /DUPLICATE_IDENTITY/);
    assert.throws(()=>setup.plan(existing,[replacement],serialize,{}), /DUPLICATE_IDENTITY/);
  }
});

test('selection includes the undo pair and required router, rejecting incompatible protection', () => {
  assert.deepEqual(setup.expandSelection(['canonical.undo-delete'],known),['canonical.undo-delete','canonical.undoable-delete-listener']);
  assert.deepEqual(setup.expandSelection(['canonical.show-frequent'],known),['canonical.show-frequent','canonical.dispatcher']);
  assert.throws(()=>setup.expandSelection(['canonical.show-frequent',secret.internalId],known),/PROTECTION_CONFLICT/);
  assert.throws(()=>setup.expandSelection(['invented'],known),/UNKNOWN_COMMAND/);
});
test('planning preserves native objects and unrelated commands and is idempotent', () => {
  const custom = {name:'Custom',cmd:'other',re:/^foo$/};
  const before = [custom,{...router,cmd:'old'}];
  const plan = setup.plan(before,[router],serialize,{});
  assert.equal(plan.commands[0],router);
  assert.equal(plan.commands[1],custom);
  assert.equal(custom.re.test('foo'),true);
  assert.deepEqual(plan.updated,[router.internalId]);
  assert.deepEqual(setup.plan(plan.commands,[router],serialize,{}).unchanged,[router.internalId]);
  assert.equal(before[1].cmd,'old');
});
test('a restart is requested only when the persistent undo listener is actually added or updated', () => {
  const listener={internalId:'canonical.undoable-delete-listener',name:'Listener',isScript:true,cmd:'listener'};
  assert.equal(setup.plan([],[listener],serialize,{}).needsRestart,true);
  assert.equal(setup.plan([{...listener,cmd:'old'}],[listener],serialize,{}).needsRestart,true);
  assert.equal(setup.plan([listener],[listener],serialize,{}).needsRestart,false);
  assert.equal(setup.plan([{...router,cmd:'old'}],[router],serialize,{}).needsRestart,false);
});
test('only the selected protection alternative replaces the incompatible handler', () => {
  const p = setup.plan([router,{name:'Mine',cmd:'mine'}],[secret],serialize,{});
  assert.deepEqual(p.replacedProtection,[router.internalId]);
  assert.deepEqual(p.commands.map(x=>x.name),['Secret Protection','Mine']);
});
test('unselected commands keep their complete native objects while the router is updated', () => {
  const other = {internalId:'canonical.ocr', name:'Copy Text in Image', cmd:'old', enable:true, re:/^KEEP$/, globalShortcuts:[]};
  const moonlander = {name:'Moonlander: Smart Title Case', cmd:'existing companion', globalShortcuts:['F13']};
  const disabled = {name:'Old URL handler', cmd:'existing vendor', enable:false};
  const before = [{...router,cmd:'old'}, other, moonlander, disabled];
  const original = serialize(before);
  const p = setup.plan(before,[router],serialize,{});
  assert.deepEqual(p.updated,['canonical.dispatcher']);
  assert.equal(p.preserved,3);
  [other,moonlander,disabled].forEach((entry,index)=>assert.equal(p.commands[index+1],entry));
  assert.equal(serialize(before),original);
});
test('only a retired command that was asked for is removed', () => {
  const retired = {internalId:'canonical.gone', name:'Gone', cmd:'x'}, mine = {name:'Mine', cmd:'y'};
  const p = setup.plan([retired,mine],[],serialize,{},['canonical.gone']);
  assert.deepEqual([p.commands,p.removed,p.preserved],[[mine],['canonical.gone'],1]);
  assert.deepEqual(setup.plan([mine],[],serialize,{},['canonical.gone']).removed,[]);
  const kept = setup.plan([retired,mine],[router],serialize,{},[]);
  assert.deepEqual([kept.removed,kept.commands[1]],[[],retired]);
});
test('status tells an outdated command from a current one, whatever the user set on it', () => {
  const mine = {name:'Mine',cmd:'y'}, undo = {internalId:'canonical.undo-delete',cmd:'undo',shortcuts:['Ctrl+Z'],globalShortcuts:[],isGlobalShortcut:false};
  const catalog = [router,secret,undo];
  assert.deepEqual(setup.status([mine],catalog,serialize),{});
  assert.deepEqual(setup.status([router,mine,{...undo,shortcuts:['F9'],enable:false}],catalog,serialize),
    {'canonical.dispatcher':'current','canonical.undo-delete':'current'});
  assert.deepEqual(setup.status([router,{...undo,cmd:'old',shortcuts:['F9']}],catalog,serialize)['canonical.undo-delete'],'update');
  const packaged = {...undo,shortcuts:[],globalShortcuts:['F13'],isGlobalShortcut:true};
  // CopyQ writes shortcuts in its own way, which is no reason for an update.
  assert.deepEqual(setup.status([{...packaged,globalShortcuts:['f13']}],[packaged],serialize),{'canonical.undo-delete':'current'});
  assert.equal(setup.status([mine,router],catalog,serialize)['canonical.dispatcher'],'update'); // Protection must come first.
});
test('duplicate identities, unowned names and shortcut collisions stop before mutation', () => {
  assert.throws(()=>setup.plan([router,router],[router],serialize,{}),/DUPLICATE_IDENTITY/);
  assert.throws(()=>setup.plan([{name:router.name,cmd:'user'}],[router],serialize,{}),/NAME_CONFLICT/);
  assert.throws(()=>setup.plan([{name:'Mine',shortcuts:['ctrl+z']}],[undo],serialize,{}),/SHORTCUT_CONFLICT/);
  const p = setup.plan([{name:'Mine',shortcuts:['ctrl+z']}],[undo],serialize,{'canonical.undo-delete':{local:['Ctrl+Shift+Z'],global:[]}});
  assert.deepEqual(p.commands[1].shortcuts,['Ctrl+Shift+Z']);
  assert.deepEqual(undo.shortcuts,['Ctrl+Z']);
});
test('an update keeps a command, its global shortcut and its shortcuts as the user left them', () => {
  const custom = {name:'Custom',cmd:'mine',enable:true};
  const pack = {internalId:'canonical.ocr',name:'OCR',cmd:'new',enable:true,shortcuts:[],globalShortcuts:['meta+ctrl+t'],isGlobalShortcut:true};
  const installed = {...pack,cmd:'old',enable:false,isGlobalShortcut:false};
  const same = {'canonical.ocr':{local:[],global:['Meta+Ctrl+T']}};
  for (const overrides of [{}, same]) {
    const p = setup.plan([custom,installed],[pack],serialize,overrides);
    assert.equal(p.commands[1].cmd,'new');
    assert.equal(p.commands[1].enable,false);
    assert.equal(p.commands[1].isGlobalShortcut,false);
    assert.deepEqual([p.keptDisabled,p.keptGlobalOff],[['canonical.ocr'],['canonical.ocr']]);
    assert.deepEqual(setup.plan(p.commands,[pack],serialize,overrides).unchanged,['canonical.ocr']);
  }
  const edited = setup.plan([installed],[pack],serialize,{'canonical.ocr':{local:[],global:['F9']}});
  assert.equal(edited.commands[0].isGlobalShortcut,true);
  assert.deepEqual(edited.keptGlobalOff,[]);
  const own = setup.plan([{...installed,shortcuts:['ctrl+k'],globalShortcuts:['f9']}],[pack],serialize,{}).commands[0];
  assert.deepEqual([own.shortcuts,own.globalShortcuts],[['ctrl+k'],['f9']]);
  assert.equal(setup.plan([],[pack],serialize,{}).commands[0],pack);
});
test('a disabled protection command stays off, except when it replaces the active one', () => {
  const off = {...router,cmd:'old',enable:false};
  assert.equal(setup.plan([off],[router],serialize,{}).commands[0].enable,false);
  assert.equal(setup.plan([off,{...secret,enable:false}],[router],serialize,{}).commands[0].enable,false);
  const switched = setup.plan([off,{...secret,enable:true}],[router],serialize,{});
  assert.notEqual(switched.commands[0].enable,false);
  assert.deepEqual(switched.keptDisabled,[]);
});
test('only commands that are switched on can conflict, and the message names both', () => {
  const mine = {name:'Mine',shortcuts:['ctrl+z'],enable:true};
  assert.throws(()=>setup.plan([mine],[undo],serialize,{}),/SHORTCUT_CONFLICT: ctrl\+z .*"Undo".*"Mine"|SHORTCUT_CONFLICT: ctrl\+z .*"Mine".*"Undo"/i);
  assert.doesNotThrow(()=>setup.plan([{...mine,enable:false}],[undo],serialize,{}));
  assert.doesNotThrow(()=>setup.plan([mine,{...undo,cmd:'old',enable:false}],[undo],serialize,{}));
  assert.doesNotThrow(()=>setup.plan([],[{...undo,shortcuts:['Ctrl+Z','ctrl+z']}],serialize,{}));
  const global = {name:'Mine',globalShortcuts:['f9'],isGlobalShortcut:false};
  const wants = {internalId:'canonical.ocr',name:'OCR',globalShortcuts:['F9'],isGlobalShortcut:true};
  assert.doesNotThrow(()=>setup.plan([global],[wants],serialize,{}));
  assert.throws(()=>setup.plan([{...global,isGlobalShortcut:true}],[wants],serialize,{}),/SHORTCUT_CONFLICT/);
});
