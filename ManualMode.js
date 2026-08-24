function getClientInfo() {
  return {
    "name": "Manual Pitch Mode",
    "category": "MysticTools",
    "author": "MysticILD",
    "versionNumber": 1,
    "minEditorVersion": 131329,
    "type": "SidePanelSection"
  };
}

var controls = {
  "manualModeEnabled": {
    "value": SV.create("WidgetValue"),
    "defaultValue": false,
    "paramKey": "mm_Enabled"
  },
  "pitchTransitionOffset": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.0,
    "paramKey": "mm_PTO"
  },
  "pitchTransitionDurationLeft": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.07,
    "paramKey": "mm_PTDL"
  },
  "pitchTransitionDurationRight": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.07,
    "paramKey": "mm_PTDR"
  },
  "pitchTransitionDepthLeft": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.15,
    "paramKey": "mm_PTDLf"
  },
  "pitchTransitionDepthRight": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.15,
    "paramKey": "mm_PTDRt"
  },
  "vibratoStart": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.25,
    "paramKey": "mm_VS_sec"
  },
  "vibratoLeftEase": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.20,
    "paramKey": "mm_VLE"
  },
  "vibratoRightEase": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.20,
    "paramKey": "mm_VRE"
  },
  "vibratoDepth": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 1.00,
    "paramKey": "mm_VD_st"
  },
  "vibratoFrequency": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 5.5,
    "paramKey": "mm_VF_hz"
  },
  "vibratoPhase": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 0.0,
    "paramKey": "mm_VP"
  },
  "vibratoJitter": {
    "value": SV.create("WidgetValue"),
    "defaultValue": 1.0,
    "paramKey": "mm_VJ"
  },
  "invertVibratoDirection": {
    "value": SV.create("WidgetValue"),
    "defaultValue": false,
    "paramKey": "mm_IVD"
  }
};

var statusTextValue = SV.create("WidgetValue");

for (var key in controls) {
  controls[key].value.setValue(controls[key].defaultValue);
}
statusTextValue.setValue("No notes selected");
statusTextValue.setEnabled(false);

var PITCH_CONTROL_KEYS = {
  "manualModeFlag": "mm_Flag",
  "ownerOnset": "mm_OwnerOnset",
  "ownerId": "mm_OwnerId"
};

var EXPRESSION_DATA_KEYS = {
  "owned": "mm_ExpressionOwned",
  "valueX": "mm_OriginalExpX",
  "valueY": "mm_OriginalExpY"
};

var vibratoCache = {};
var isLoadingControls = false;
var isApplying = false;
var isRestoringSelection = false;
var applyGeneration = 0;
var isTimeoutRunning = false;
var lastChangeTime = 0;
var timeoutGeneration = -1;

function loadNoteParameters(note) {
  var ret = { "enabled": false };
  var hasAnyParam = false;
  for (var key in controls) {
    var noteValue = note.getScriptData(controls[key].paramKey);
    if (noteValue !== undefined) {
      ret[key] = normaliseParameter(key, noteValue);
      if (key !== "manualModeEnabled") {
        hasAnyParam = true;
      }
    } else {
      ret[key] = controls[key].defaultValue;
    }
  }
  var explicitEnabled = note.getScriptData("mm_Enabled");
  if (explicitEnabled !== undefined) {
    ret.manualModeEnabled = explicitEnabled === true || explicitEnabled === "true";
    ret.enabled = ret.manualModeEnabled;
  } else {
    ret.manualModeEnabled = hasAnyParam;
    ret.enabled = hasAnyParam;
  }
  return ret;
}

function normaliseParameter(key, value) {
  if (key === "manualModeEnabled" || key === "invertVibratoDirection") {
    return value === true || value === "true";
  }
  var numberValue = Number(value);
  if (!isFinite(numberValue)) {
    return controls[key].defaultValue;
  }
  var limits = {
    "pitchTransitionOffset": [-0.5, 0.5],
    "pitchTransitionDurationLeft": [0, 0.5],
    "pitchTransitionDurationRight": [0, 0.5],
    "pitchTransitionDepthLeft": [-6, 6],
    "pitchTransitionDepthRight": [-6, 6],
    "vibratoStart": [0, 1],
    "vibratoLeftEase": [0.02, 0.5],
    "vibratoRightEase": [0.02, 0.5],
    "vibratoDepth": [0, 2],
    "vibratoFrequency": [1, 10],
    "vibratoPhase": [-1, 1],
    "vibratoJitter": [0, 2]
  };
  var range = limits[key];
  if (range) {
    numberValue = Math.max(range[0], Math.min(range[1], numberValue));
  }
  return numberValue;
}

function saveNoteParameters(note, params) {
  for (var key in controls) {
    note.setScriptData(controls[key].paramKey, normaliseParameter(key, params[key]));
  }
}

function getNoteId(note) {
  return String(note.getIndexInParent()) + "@" + String(note.getOnset()) + ":" + String(note.getDuration());
}

function getNoteExpressionValues(note) {
  var attributes = typeof note.getAttributes === "function" ? note.getAttributes() : {};
  attributes = attributes || {};
  return {
    "x": attributes.expValueX === undefined ? 0 : attributes.expValueX,
    "y": attributes.expValueY === undefined ? 0 : attributes.expValueY
  };
}

function enableManualExpression(note) {
  if (note.getScriptData(EXPRESSION_DATA_KEYS.owned) !== true) {
    var original = getNoteExpressionValues(note);
    note.setScriptData(EXPRESSION_DATA_KEYS.valueX, original.x);
    note.setScriptData(EXPRESSION_DATA_KEYS.valueY, original.y);
    note.setScriptData(EXPRESSION_DATA_KEYS.owned, true);
  }
  note.setAttributes({ "expValueX": -1, "expValueY": -1 });
  if (typeof note.setPitchAutoMode === "function") {
    note.setPitchAutoMode(false);
  }
}

function restoreManualExpression(note) {
  if (typeof note.setPitchAutoMode === "function") {
    note.setPitchAutoMode(true);
  }
  if (note.getScriptData(EXPRESSION_DATA_KEYS.owned) !== true) {
    var current = getNoteExpressionValues(note);
    if (current.x === -1 && current.y === -1) {
      note.setAttributes({ "expValueX": 0, "expValueY": 0 });
    }
    return;
  }
  note.setAttributes({
    "expValueX": note.getScriptData(EXPRESSION_DATA_KEYS.valueX),
    "expValueY": note.getScriptData(EXPRESSION_DATA_KEYS.valueY)
  });
  note.removeScriptData(EXPRESSION_DATA_KEYS.owned);
  note.removeScriptData(EXPRESSION_DATA_KEYS.valueX);
  note.removeScriptData(EXPRESSION_DATA_KEYS.valueY);
}

function updateWidgetValues(params) {
  isLoadingControls = true;
  for (var key in controls) {
    controls[key].value.setValue(params[key]);
  }
  isLoadingControls = false;
}

function loadNoteParametersFromWidgetValues() {
  var ret = {};
  for (var key in controls) {
    ret[key] = controls[key].value.getValue();
  }
  return ret;
}

function findPreviousNote(currentNote, group) {
  var currentIndex = currentNote.getIndexInParent();
  if (currentIndex > 0) {
    return group.getNote(currentIndex - 1);
  }
  return null;
}

function findNextNote(currentNote, group) {
  var currentIndex = currentNote.getIndexInParent();
  if (currentIndex < group.getNumNotes() - 1) {
    return group.getNote(currentIndex + 1);
  }
  return null;
}

function isContiguous(noteA, noteB) {
  if (!noteA || !noteB) return false;
  return Math.abs(noteB.getOnset() - noteA.getEnd()) <= 10;
}

function isManualModeEnabled(note) {
  var params = loadNoteParameters(note);
  return params.enabled;
}

function secondsToBlicksAt(seconds, absoluteAnchorBlicks, timeAxis) {
  var anchorSec = timeAxis.getSecondsFromBlick(absoluteAnchorBlicks);
  var targetBlicks = timeAxis.getBlickFromSeconds(anchorSec + seconds);
  return targetBlicks - absoluteAnchorBlicks;
}

function ss(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

function floatyEase(t) {
  t = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

function computeNoteGeometry(note, groupOffset, timeAxis, group) {
  var params = loadNoteParameters(note);
  var noteOnset = note.getOnset();
  var noteDuration = note.getDuration();
  var noteEnd = noteOnset + noteDuration;
  var absOnset = noteOnset + groupOffset;
  var basePitch = note.getPitch();

  var previousNote = findPreviousNote(note, group);
  var hasContiguousPrevious = isContiguous(previousNote, note);
  var previousParams = hasContiguousPrevious ? loadNoteParameters(previousNote) : null;

  var nextNote = findNextNote(note, group);
  var hasContiguousNext = isContiguous(note, nextNote);

  var incomingLeftDurationSec = previousParams
    ? previousParams.pitchTransitionDurationRight
    : params.pitchTransitionDurationLeft;

  if (!hasContiguousPrevious) {
    incomingLeftDurationSec = Math.min(incomingLeftDurationSec, 0.05);
  }

  var outgoingRightSec = params.pitchTransitionDurationRight;
  if (!hasContiguousNext) {
    outgoingRightSec = Math.min(outgoingRightSec, 0.05);
  }
  var outgoingRightBlicks = secondsToBlicksAt(outgoingRightSec, noteEnd + groupOffset, timeAxis);

  var transitionOffsetBlicks = secondsToBlicksAt(params.pitchTransitionOffset, absOnset, timeAxis);
  var transitionPoint = noteOnset + transitionOffsetBlicks;

  var durationLeftBlicks = secondsToBlicksAt(incomingLeftDurationSec, transitionPoint + groupOffset, timeAxis);
  var durationRightBlicks = secondsToBlicksAt(params.pitchTransitionDurationLeft, transitionPoint + groupOffset, timeAxis);

  var transitionStart = transitionPoint - durationLeftBlicks;
  var transitionEnd = transitionPoint + durationRightBlicks;
  var hasTransition = (durationLeftBlicks > 0 || durationRightBlicks > 0);

  var pitchDiff = hasContiguousPrevious ? (previousNote.getPitch() - basePitch) : 0;
  var leftDepth = 0, rightDepth = 0;
  if (hasTransition) {
    var directionLeft, directionRight;
    if (!hasContiguousPrevious) {
      directionLeft = -1;
      directionRight = 1;
    } else if (pitchDiff < 0) {
      directionLeft = -1;
      directionRight = 1;
    } else {
      directionLeft = 1;
      directionRight = -1;
    }
    leftDepth = hasContiguousPrevious
      ? pitchDiff + previousParams.pitchTransitionDepthRight * directionLeft
      : -params.pitchTransitionDepthLeft;
    rightDepth = params.pitchTransitionDepthLeft * directionRight;
  }

  var vibratoStartBlicks = secondsToBlicksAt(params.vibratoStart, absOnset, timeAxis);
  var vibratoStartPosition = noteOnset + vibratoStartBlicks;

  var vibratoLimit;
  if (hasContiguousNext && nextNote) {
    var nextAbsOnset = nextNote.getOnset() + groupOffset;
    var nextTransitionOffsetBlicks = secondsToBlicksAt(
      loadNoteParameters(nextNote).pitchTransitionOffset, nextAbsOnset, timeAxis);
    var nextTransitionPoint = nextNote.getOnset() + nextTransitionOffsetBlicks;
    var nextDurationLeftBlicks = secondsToBlicksAt(
      params.pitchTransitionDurationRight, nextTransitionPoint + groupOffset, timeAxis);
    var nextTransitionStart = nextTransitionPoint - nextDurationLeftBlicks;
    vibratoLimit = Math.min(noteEnd, nextTransitionStart);
  } else {
    vibratoLimit = noteEnd - durationRightBlicks;
  }

  var curveStart = hasContiguousPrevious ? transitionStart : (hasTransition ? transitionStart : noteOnset);
  var curveEnd = hasContiguousNext ? noteEnd : noteEnd + outgoingRightBlicks;

  return {
    params: params,
    noteOnset: noteOnset,
    noteDuration: noteDuration,
    noteEnd: noteEnd,
    absOnset: absOnset,
    basePitch: basePitch,
    previousNote: previousNote,
    hasContiguousPrevious: hasContiguousPrevious,
    previousParams: previousParams,
    nextNote: nextNote,
    hasContiguousNext: hasContiguousNext,
    transitionPoint: transitionPoint,
    durationLeftBlicks: durationLeftBlicks,
    durationRightBlicks: durationRightBlicks,
    transitionStart: transitionStart,
    transitionEnd: transitionEnd,
    hasTransition: hasTransition,
    pitchDiff: pitchDiff,
    leftDepth: leftDepth,
    rightDepth: rightDepth,
    vibratoStartPosition: vibratoStartPosition,
    vibratoLimit: vibratoLimit,
    outgoingRightBlicks: outgoingRightBlicks,
    curveStart: curveStart,
    curveEnd: curveEnd
  };
}

function getVibratoConfig(note, groupOffset, timeAxis, group) {
  var cacheKey = getNoteId(note);
  if (vibratoCache[cacheKey] !== undefined) {
    return vibratoCache[cacheKey];
  }

  var g = computeNoteGeometry(note, groupOffset, timeAxis, group);
  var params = g.params;

  if (params.vibratoDepth <= 0 || params.vibratoFrequency <= 0) {
    vibratoCache[cacheKey] = null;
    return null;
  }

  var vibratoStartPosition = g.vibratoStartPosition;
  var vibratoLimit = g.vibratoLimit;

  var absVibratoStart = vibratoStartPosition + groupOffset;
  var periodBlicks = secondsToBlicksAt(1.0 / params.vibratoFrequency, absVibratoStart, timeAxis);
  if (periodBlicks <= 0) {
    vibratoCache[cacheKey] = null;
    return null;
  }

  var totalVibratoBlicks = vibratoLimit - vibratoStartPosition;
  if (totalVibratoBlicks <= 0) {
    vibratoCache[cacheKey] = null;
    return null;
  }

  var easeInBlicks = secondsToBlicksAt(params.vibratoLeftEase, absVibratoStart, timeAxis);
  var easeOutBlicks = secondsToBlicksAt(params.vibratoRightEase, vibratoLimit + groupOffset, timeAxis);

  if (easeInBlicks + easeOutBlicks > totalVibratoBlicks) {
    var scale = totalVibratoBlicks / (easeInBlicks + easeOutBlicks);
    easeInBlicks *= scale;
    easeOutBlicks *= scale;
  }

  var config = {
    vibratoStartPosition: vibratoStartPosition,
    vibratoLimit: vibratoLimit,
    periodBlicks: periodBlicks,
    easeInBlicks: easeInBlicks,
    easeOutBlicks: easeOutBlicks,
    totalVibratoBlicks: totalVibratoBlicks,
    params: params
  };

  vibratoCache[cacheKey] = config;
  return config;
}

function getVibratoValueAt(note, absoluteBlick, groupOffset, timeAxis, group) {
  var config = getVibratoConfig(note, groupOffset, timeAxis, group);
  if (!config) return 0;
  if (absoluteBlick < config.vibratoStartPosition || absoluteBlick > config.vibratoLimit) return 0;

  var relPos = absoluteBlick - config.vibratoStartPosition;
  var phase = relPos * 2 * Math.PI / config.periodBlicks + config.params.vibratoPhase * 2 * Math.PI;

  var depthMult = 1.0;
  if (relPos < config.easeInBlicks && config.easeInBlicks > 0) {
    var t = relPos / config.easeInBlicks;
    depthMult = t * t * (3 - 2 * t);
  } else if (relPos > config.totalVibratoBlicks - config.easeOutBlicks && config.easeOutBlicks > 0) {
    var t = Math.max(0, (config.totalVibratoBlicks - relPos) / config.easeOutBlicks);
    depthMult = t * t * (3 - 2 * t);
  }

  var jitterNoise = 1.0;
  if (config.params.vibratoJitter > 0) {
    var jVal = config.params.vibratoJitter;
    var currentAbsBlick = absoluteBlick + groupOffset;
    var startAbsBlick = config.vibratoStartPosition + groupOffset;
    var relSec = timeAxis.getSecondsFromBlick(currentAbsBlick) - timeAxis.getSecondsFromBlick(startAbsBlick);
    var noise = Math.sin(relSec * 13.1) * 0.4 + Math.sin(relSec * 27.3) * 0.3 + Math.sin(relSec * 59.1) * 0.3;
    jitterNoise = 1.0 + noise * 0.25 * jVal;
  }

  var sinVal = Math.sin(phase);
  if (config.params.invertVibratoDirection) sinVal = -sinVal;

  return config.params.vibratoDepth * 0.5 * depthMult * jitterNoise * sinVal;
}

function tagManualPitchControl(pitchControl, note) {
  pitchControl.setScriptData(PITCH_CONTROL_KEYS.manualModeFlag, true);
  pitchControl.setScriptData(PITCH_CONTROL_KEYS.ownerId, getNoteId(note));
  pitchControl.setScriptData(PITCH_CONTROL_KEYS.ownerOnset, note.getOnset());
}

function evalTransition(g, pos) {
  var start = g.transitionStart;
  var end = g.transitionEnd;
  var P_prev = g.previousNote.getPitch();
  var P_curr = g.basePitch;
  var totalDelta = P_curr - P_prev;

  if (pos <= start) return 0;
  if (pos >= end) return totalDelta;

  var totalDur = g.durationLeftBlicks + g.durationRightBlicks;
  var lb = pos - start;

  var pre = g.durationLeftBlicks > 0 ? g.durationLeftBlicks * 0.5 : 0;
  var post = g.durationLeftBlicks + (g.durationRightBlicks > 0 ? g.durationRightBlicks * 0.5 : 0);

  var scoop = 0;
  if (g.durationLeftBlicks > 0 && lb <= pre) {
    scoop = g.pitchDiff + (g.leftDepth - g.pitchDiff) * floatyEase(lb / pre);
  } else if (lb <= post) {
    var seg = post - pre;
    scoop = g.leftDepth + (g.rightDepth - g.leftDepth) * floatyEase(seg > 0 ? (lb - pre) / seg : 1);
  } else {
    var seg = totalDur - post;
    scoop = g.rightDepth * (1 - floatyEase(seg > 0 ? (lb - post) / seg : 1));
  }

  return (P_curr + scoop) - P_prev;
}

function evalIsolatedEntrance(g, pos) {
  var start = g.transitionStart;
  var end = g.transitionEnd;
  if (pos <= start || pos >= end) return 0;
  var lb = pos - start;
  if (g.durationLeftBlicks > 0 && lb <= g.durationLeftBlicks) {
    return g.leftDepth * ss(lb / g.durationLeftBlicks);
  } else {
    var rb = lb - g.durationLeftBlicks;
    return g.leftDepth * (1 - ss(g.durationRightBlicks > 0 ? rb / g.durationRightBlicks : 1));
  }
}

function evalIsolatedExit(g, pos) {
  var peakPos = g.noteEnd;
  var start = peakPos - g.durationRightBlicks;
  var end = peakPos + g.outgoingRightBlicks;

  if (pos <= start || pos >= end) return 0;

  var outDepth = -g.params.pitchTransitionDepthRight;

  if (pos <= peakPos) {
    var seg = peakPos - start;
    var relT = seg > 0 ? (pos - start) / seg : 1;
    return outDepth * ss(relT);
  } else {
    var seg = end - peakPos;
    var relT = seg > 0 ? (pos - peakPos) / seg : 1;
    return outDepth * (1 - ss(relT));
  }
}

function getPhraseBasePitchAt(phraseGeoms, pos) {
  var N = phraseGeoms.length;
  if (N === 0) return 0;

  var g0 = phraseGeoms[0];
  var pitch = g0.basePitch;

  if (!g0.hasContiguousPrevious && g0.hasTransition) {
    pitch += evalIsolatedEntrance(g0, pos);
  }

  for (var i = 1; i < N; i++) {
    pitch += evalTransition(phraseGeoms[i], pos);
  }

  var gLast = phraseGeoms[N - 1];
  if (!gLast.hasContiguousNext && gLast.outgoingRightBlicks > 0) {
    pitch += evalIsolatedExit(gLast, pos);
  }

  return pitch;
}

function getPhraseVibratoAt(phraseNotes, phraseGeoms, pos, groupOffset, timeAxis, group) {
  for (var i = 0; i < phraseNotes.length; i++) {
    var g = phraseGeoms[i];
    if (pos >= g.vibratoStartPosition && pos <= g.vibratoLimit) {
      return getVibratoValueAt(phraseNotes[i], pos, groupOffset, timeAxis, group);
    }
  }
  return 0;
}

function addPitchControlsToPhrase(phraseNotes, groupRef) {
  if (phraseNotes.length === 0) return;

  var group = groupRef.getTarget();
  var project = SV.getProject();
  var timeAxis = project.getTimeAxis();
  var groupOffset = groupRef.getTimeOffset();

  var geoms = [];
  for (var i = 0; i < phraseNotes.length; i++) {
    geoms.push(computeNoteGeometry(phraseNotes[i], groupOffset, timeAxis, group));
  }

  var phraseStart = geoms[0].curveStart;
  var phraseEnd = geoms[0].curveEnd;
  for (var i = 1; i < geoms.length; i++) {
    if (geoms[i].curveStart < phraseStart) phraseStart = geoms[i].curveStart;
    if (geoms[i].curveEnd > phraseEnd) phraseEnd = geoms[i].curveEnd;
  }

  var firstBasePitch = geoms[0].basePitch;
  var maxStepBlicks = secondsToBlicksAt(0.005, geoms[0].absOnset, timeAxis);
  var stepBlicks = maxStepBlicks;

  for (var i = 0; i < phraseNotes.length; i++) {
    var g = geoms[i];
    if (g.params.vibratoDepth > 0 && g.params.vibratoFrequency > 0 && g.vibratoStartPosition < phraseEnd) {
      var absVS = g.vibratoStartPosition + groupOffset;
      var pb = secondsToBlicksAt(1.0 / g.params.vibratoFrequency, absVS, timeAxis);
      var s = Math.max(pb / 48, secondsToBlicksAt(0.001, absVS, timeAxis));
      if (s < stepBlicks) stepBlicks = s;
    }
  }

  function pitchAt(pos) {
    var baseP = getPhraseBasePitchAt(geoms, pos);
    var vibP = getPhraseVibratoAt(phraseNotes, geoms, pos, groupOffset, timeAxis, group);
    return (baseP - firstBasePitch) + vibP;
  }

  var points = [];
  var pos = phraseStart;
  while (pos < phraseEnd) {
    points.push([pos - phraseStart, pitchAt(pos)]);
    pos += stepBlicks;
  }
  points.push([phraseEnd - phraseStart, pitchAt(phraseEnd)]);

  if (points.length >= 2) {
    var curve = SV.create("PitchControlCurve");
    curve.setPosition(phraseStart);
    curve.setPitch(firstBasePitch);
    curve.setPoints(points);
    tagManualPitchControl(curve, phraseNotes[0]);
    group.addPitchControl(curve);
  }
}

function applyToSelectedNotes() {
  isApplying = true;
  vibratoCache = {};
  var editor = SV.getMainEditor();
  if (!editor) {
    isApplying = false;
    return;
  }
  var selection = editor.getSelection();
  if (!selection) {
    isApplying = false;
    return;
  }
  var selectedNotes = selection.getSelectedNotes();

  if (selectedNotes.length === 0) {
    statusTextValue.setValue("No notes selected");
    isApplying = false;
    return;
  }

  var currentGroup = editor.getCurrentGroup();
  if (!currentGroup) {
    isApplying = false;
    return;
  }
  var group = currentGroup.getTarget();
  if (!group) {
    isApplying = false;
    return;
  }
  var newParamsToSet = loadNoteParametersFromWidgetValues();

  SV.getProject().newUndoRecord();

  for (var i = 0; i < selectedNotes.length; i++) {
    var note = selectedNotes[i];
    saveNoteParameters(note, newParamsToSet);
    if (!newParamsToSet.manualModeEnabled) {
      restoreManualExpression(note);
    }
  }

  var notesToProcess = [];
  var processedIds = {};
  var processedOnsets = {};

  function collectNotes(note) {
    var noteId = getNoteId(note);
    if (processedIds[noteId]) return;
    processedIds[noteId] = true;
    processedOnsets[note.getOnset()] = true;
    notesToProcess.push(note);

    var prev = findPreviousNote(note, group);
    if (isContiguous(prev, note)) {
      var prevParams = loadNoteParameters(prev);
      if (prevParams.enabled) collectNotes(prev);
    }

    var next = findNextNote(note, group);
    if (isContiguous(note, next)) {
      var nextParams = loadNoteParameters(next);
      if (nextParams.enabled) collectNotes(next);
    }
  }

  for (var i = 0; i < selectedNotes.length; i++) {
    collectNotes(selectedNotes[i]);
  }

  var pitchControlsToRemove = [];
  for (var i = 0; i < group.getNumPitchControls(); i++) {
    var pitchControl = group.getPitchControl(i);
    if (!pitchControl) continue;
    if (pitchControl.getScriptData(PITCH_CONTROL_KEYS.manualModeFlag) === true) {
      var ownerId = pitchControl.getScriptData(PITCH_CONTROL_KEYS.ownerId);
      var owner = pitchControl.getScriptData(PITCH_CONTROL_KEYS.ownerOnset);
      if ((ownerId !== undefined && processedIds[ownerId]) ||
          (ownerId === undefined && owner !== undefined && processedOnsets[owner])) {
        pitchControlsToRemove.push(i);
      } else {
        var pos = pitchControl.getPosition();
        for (var j = 0; j < notesToProcess.length; j++) {
          var n = notesToProcess[j];
          var nOnset = n.getOnset();
          var nEnd = nOnset + n.getDuration();
          var params = loadNoteParameters(n);
          var tolerance = (params.pitchTransitionDurationRight * SV.QUARTER) || (SV.QUARTER * 0.05);
          if (pos >= nOnset - tolerance && pos <= nEnd) {
            pitchControlsToRemove.push(i);
            break;
          }
        }
      }
    }
  }

  for (var i = pitchControlsToRemove.length - 1; i >= 0; i--) {
    group.removePitchControl(pitchControlsToRemove[i]);
  }

  var enabledNotes = [];
  for (var i = 0; i < notesToProcess.length; i++) {
    var n = notesToProcess[i];
    var params = loadNoteParameters(n);
    if (params.enabled) {
      enableManualExpression(n);
      enabledNotes.push(n);
    }
  }
  enabledNotes.sort(function(a, b) { return a.getOnset() - b.getOnset(); });

  var phrases = [];
  var currentPhrase = [];
  for (var i = 0; i < enabledNotes.length; i++) {
    var n = enabledNotes[i];
    if (currentPhrase.length === 0) {
      currentPhrase.push(n);
    } else {
      var prev = currentPhrase[currentPhrase.length - 1];
      if (isContiguous(prev, n)) {
        currentPhrase.push(n);
      } else {
        phrases.push(currentPhrase);
        currentPhrase = [n];
      }
    }
  }
  if (currentPhrase.length > 0) phrases.push(currentPhrase);

  for (var p = 0; p < phrases.length; p++) {
    addPitchControlsToPhrase(phrases[p], currentGroup);
  }

  isRestoringSelection = true;
  for (var i = 0; i < selectedNotes.length; i++) {
    selection.selectNote(selectedNotes[i]);
  }
  isRestoringSelection = false;
  isApplying = false;
  onSelectionChanged();

  statusTextValue.setValue("Applied to " + selectedNotes.length + " note(s)");
}

function updateWidgetEnabledStates() {
  var editor = SV.getMainEditor();
  if (!editor) return;
  var selection = editor.getSelection();
  if (!selection) return;
  var selectedNotes = selection.getSelectedNotes();
  if (selectedNotes.length > 0) {
    var isEnabled = controls.manualModeEnabled.value.getValue();
    for (var key in controls) {
      controls[key].value.setEnabled(key === "manualModeEnabled" ? true : isEnabled);
    }
  } else {
    for (var key in controls) {
      controls[key].value.setEnabled(false);
    }
  }
}

function onSelectionChanged() {
  if (isApplying || isRestoringSelection) return;
  applyGeneration++;
  isTimeoutRunning = false;
  var editor = SV.getMainEditor();
  if (!editor) return;
  var selection = editor.getSelection();
  if (!selection) return;
  var selectedNotes = selection.getSelectedNotes();

  if (selectedNotes.length > 0) {
    var params = loadNoteParameters(selectedNotes[0]);
    updateWidgetValues(params);

    var enabledCount = 0;
    var mixedStatus = false;
    var firstNoteEnabled = isManualModeEnabled(selectedNotes[0]);
    for (var i = 0; i < selectedNotes.length; i++) {
      if (isManualModeEnabled(selectedNotes[i])) enabledCount++;
      if (i > 0 && isManualModeEnabled(selectedNotes[i]) !== firstNoteEnabled) mixedStatus = true;
    }

    var statusMsg = selectedNotes.length + " note(s) selected\n";
    if (mixedStatus) {
      statusMsg += "Manual Mode: " + enabledCount + "/" + selectedNotes.length + " enabled (mixed)";
    } else if (enabledCount === selectedNotes.length) {
      statusMsg += "Manual Mode: enabled";
    } else {
      statusMsg += "Manual Mode: disabled";
    }

    statusTextValue.setValue(statusMsg);
  } else {
    statusTextValue.setValue("No notes selected");
  }

  updateWidgetEnabledStates();
}

var editor = SV.getMainEditor();
if (editor) {
  var sel = editor.getSelection();
  if (sel) {
    sel.registerSelectionCallback(function(selectionType) {
      if (selectionType === "note" || selectionType === "notes" || !selectionType) {
        onSelectionChanged();
      }
    });

    sel.registerClearCallback(function(selectionType) {
      if (selectionType === "notes" || selectionType === "note" || !selectionType) {
        onSelectionChanged();
      }
    });
  }
}

function debouncedApply() {
  if (isLoadingControls) return;
  lastChangeTime = new Date().getTime();
  if (isTimeoutRunning) return;
  isTimeoutRunning = true;
  timeoutGeneration = applyGeneration;
  runCheck(applyGeneration);
}

function runCheck(generation) {
  SV.setTimeout(50, function() {
    if (generation !== applyGeneration) {
      if (generation === timeoutGeneration) {
        isTimeoutRunning = false;
      }
      return;
    }
    var now = new Date().getTime();
    if (now - lastChangeTime >= 150) {
      isTimeoutRunning = false;
      applyToSelectedNotes();
    } else {
      runCheck(generation);
    }
  });
}

for (var key in controls) {
  (function(currentKey) {
    controls[currentKey].value.setValueChangeCallback(function() {
      if (isLoadingControls) return;
      debouncedApply();
      if (currentKey === "manualModeEnabled") {
        updateWidgetEnabledStates();
      }
    });
  })(key);
}

onSelectionChanged();

function getSidePanelSectionState() {
  return {
    "title": "Manual Pitch Mode",
    "rows": [
      {
        "type": "Container",
        "columns": [
          {
            "type": "CheckBox",
            "text": "Enable Manual Mode",
            "value": controls.manualModeEnabled.value,
            "width": 1.0
          }
        ]
      },
      { "type": "Label", "text": "Pitch Transition:" },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Offset",
            "format": "%1.3f sec",
            "minValue": -0.500,
            "maxValue": 0.500,
            "interval": 0.005,
            "value": controls.pitchTransitionOffset.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Duration Left",
            "format": "%1.3f sec",
            "minValue": 0.000,
            "maxValue": 0.500,
            "interval": 0.005,
            "value": controls.pitchTransitionDurationLeft.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Duration Right",
            "format": "%1.3f sec",
            "minValue": 0.000,
            "maxValue": 0.500,
            "interval": 0.005,
            "value": controls.pitchTransitionDurationRight.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Depth Left",
            "format": "%1.2f smt.",
            "minValue": -6.00,
            "maxValue": 6.00,
            "interval": 0.01,
            "value": controls.pitchTransitionDepthLeft.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Depth Right",
            "format": "%1.2f smt.",
            "minValue": -6.00,
            "maxValue": 6.00,
            "interval": 0.01,
            "value": controls.pitchTransitionDepthRight.value,
            "width": 1.0
          }
        ]
      },
      { "type": "Label", "text": "Vibrato:" },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Start",
            "format": "%1.3f sec",
            "minValue": 0.000,
            "maxValue": 1.000,
            "interval": 0.005,
            "value": controls.vibratoStart.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Left",
            "format": "%1.2f sec",
            "minValue": 0.02,
            "maxValue": 0.50,
            "interval": 0.01,
            "value": controls.vibratoLeftEase.value,
            "width": 0.5
          },
          {
            "type": "Slider",
            "text": "Right",
            "format": "%1.2f sec",
            "minValue": 0.02,
            "maxValue": 0.50,
            "interval": 0.01,
            "value": controls.vibratoRightEase.value,
            "width": 0.5
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Depth",
            "format": "%1.2f smt.",
            "minValue": 0.00,
            "maxValue": 2.00,
            "interval": 0.01,
            "value": controls.vibratoDepth.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Freq",
            "format": "%1.2f Hz",
            "minValue": 1.00,
            "maxValue": 10.00,
            "interval": 0.05,
            "value": controls.vibratoFrequency.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Phase",
            "format": "%1.3f x",
            "minValue": -1.000,
            "maxValue": 1.000,
            "interval": 0.010,
            "value": controls.vibratoPhase.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "Slider",
            "text": "Jitter",
            "format": "%1.3f x",
            "minValue": 0.000,
            "maxValue": 2.000,
            "interval": 0.050,
            "value": controls.vibratoJitter.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "CheckBox",
            "text": "Invert Vibrato Direction",
            "value": controls.invertVibratoDirection.value,
            "width": 1.0
          }
        ]
      },
      {
        "type": "Container",
        "columns": [
          {
            "type": "TextArea",
            "value": statusTextValue,
            "height": 60,
            "width": 1.0,
            "readOnly": true
          }
        ]
      }
    ]
  };
}
