function getClientInfo() {
  return {
    "name": "Manual Pitch Mode",
    "category": "MysticTools",
    "author": "MysticILD",
    "versionNumber": 4,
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
  "ownerOnset": "mm_OwnerOnset"
};

var pendingApplyVersion = 0;
var vibratoCache = {};

function loadNoteParameters(note) {
  var ret = { "enabled": false };
  var hasAnyParam = false;
  for (var key in controls) {
    var noteValue = note.getScriptData(controls[key].paramKey);
    if (noteValue !== undefined) {
      ret[key] = noteValue;
      if (key !== "manualModeEnabled") {
        hasAnyParam = true;
      }
    } else {
      ret[key] = controls[key].defaultValue;
    }
  }

  var explicitEnabled = note.getScriptData("mm_Enabled");
  if (explicitEnabled !== undefined) {
    ret.manualModeEnabled = explicitEnabled;
    ret.enabled = explicitEnabled;
  } else {
    ret.manualModeEnabled = hasAnyParam;
    ret.enabled = hasAnyParam;
  }

  return ret;
}

function saveNoteParameters(note, params) {
  for (var key in controls) {
    note.setScriptData(controls[key].paramKey, params[key]);
  }
}

function resetNoteParameters(note) {
  for (var key in controls) {
    note.removeScriptData(controls[key].paramKey);
  }
}

function updateWidgetValues(params) {
  for (var key in controls) {
    controls[key].value.setValue(params[key]);
  }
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

function isManualModeEnabled(note) {
  var params = loadNoteParameters(note);
  return params.enabled;
}

function clearPitchControlsForNote(group, noteOnset, noteEnd, transitionWidth) {
  var pitchControlsToRemove = [];
  var tolerance = transitionWidth || (SV.QUARTER * 0.05);
  for (var i = 0; i < group.getNumPitchControls(); i++) {
    var pitchControl = group.getPitchControl(i);
    if (pitchControl.getScriptData(PITCH_CONTROL_KEYS.manualModeFlag) === true) {
      var owner = pitchControl.getScriptData(PITCH_CONTROL_KEYS.ownerOnset);
      if (owner === noteOnset) {
        pitchControlsToRemove.push(i);
      } else if (owner === undefined) {
        var pos = pitchControl.getPosition();
        if (pos >= noteOnset - tolerance && pos <= noteEnd) {
          pitchControlsToRemove.push(i);
        }
      }
    }
  }
  
  for (var i = pitchControlsToRemove.length - 1; i >= 0; i--) {
    group.removePitchControl(pitchControlsToRemove[i]);
  }
}

function secondsToBlicksAt(seconds, absoluteAnchorBlicks, timeAxis) {
  var anchorSec = timeAxis.getSecondsFromBlick(absoluteAnchorBlicks);
  var targetBlicks = timeAxis.getBlickFromSeconds(anchorSec + seconds);
  return targetBlicks - absoluteAnchorBlicks;
}

function getVibratoConfig(note, groupOffset, timeAxis, group) {
  var onset = note.getOnset();
  if (vibratoCache[onset] !== undefined) {
    return vibratoCache[onset];
  }

  var params = loadNoteParameters(note);
  if (params.vibratoDepth <= 0 || params.vibratoFrequency <= 0) {
    vibratoCache[onset] = null;
    return null;
  }

  var noteOnset = note.getOnset();
  var noteDuration = note.getDuration();
  var noteEnd = noteOnset + noteDuration;
  var absOnset = noteOnset + groupOffset;
  var basePitch = note.getPitch();

  var rangeStart = Math.max(0, noteOnset - SV.QUARTER / 4);
  var previousNote = findPreviousNote(note, group);
  if (previousNote) {
    if (previousNote.getEnd() === noteOnset) {
      rangeStart = previousNote.getOnset();
    } else {
      rangeStart = Math.max(rangeStart, previousNote.getEnd());
    }
  }

  var pitchDiff = previousNote ? (previousNote.getPitch() - basePitch) : 0;
  var durationRightOfCurrentBlicks = secondsToBlicksAt(params.pitchTransitionDurationRight, noteEnd + groupOffset, timeAxis);
  var rangeEnd = noteEnd;
  var nextNote = findNextNote(note, group);
  if (nextNote && nextNote.getOnset() === noteEnd && (nextNote.getPitch() - basePitch) !== 0) {
    var nextNoteParams = loadNoteParameters(nextNote);
    var nextNoteTransitionOffsetBlicks = secondsToBlicksAt(nextNoteParams.pitchTransitionOffset, nextNote.getOnset() + groupOffset, timeAxis);
    var nextNoteTransitionPoint = nextNote.getOnset() + nextNoteTransitionOffsetBlicks;
    rangeEnd = Math.min(rangeEnd, nextNoteTransitionPoint - durationRightOfCurrentBlicks - 1);
  }

  var transitionOffsetBlicks = secondsToBlicksAt(params.pitchTransitionOffset, absOnset, timeAxis);
  var transitionPoint = noteOnset + transitionOffsetBlicks;
  transitionPoint = Math.max(transitionPoint, rangeStart);
  transitionPoint = Math.min(transitionPoint, rangeEnd);

  var prevParams = previousNote ? loadNoteParameters(previousNote) : null;
  var prevDurationRightSec = prevParams ? prevParams.pitchTransitionDurationRight : 0.07;
  var rawDurationLeftBlicks = secondsToBlicksAt(prevDurationRightSec, transitionPoint + groupOffset, timeAxis);
  var maxLeftSpace = transitionPoint - rangeStart;
  var durationLeftBlicks = Math.max(0, Math.min(rawDurationLeftBlicks, maxLeftSpace));

  var rawDurationRightBlicks = secondsToBlicksAt(params.pitchTransitionDurationLeft, transitionPoint + groupOffset, timeAxis);
  var maxRightSpace = rangeEnd - transitionPoint;
  var durationRightBlicks = Math.max(0, Math.min(rawDurationRightBlicks, maxRightSpace));

  var transitionEnd = transitionPoint + durationRightBlicks;
  var hasPrevContiguous = (previousNote && previousNote.getEnd() === noteOnset && pitchDiff !== 0);
  var transitionBound = hasPrevContiguous ? transitionEnd : noteOnset;
  var vibratoStartBlicks = secondsToBlicksAt(params.vibratoStart, absOnset, timeAxis);
  var vibratoStartPosition = Math.max(noteOnset + vibratoStartBlicks, transitionBound);

  var vibratoLimit = noteEnd;
  if (nextNote && nextNote.getOnset() === noteEnd && (nextNote.getPitch() - basePitch) !== 0) {
    var nextNoteParams = loadNoteParameters(nextNote);
    var nextNoteTransitionOffsetBlicks = secondsToBlicksAt(nextNoteParams.pitchTransitionOffset, nextNote.getOnset() + groupOffset, timeAxis);
    vibratoLimit = nextNote.getOnset() + nextNoteTransitionOffsetBlicks;
  }

  var absVibratoStart = vibratoStartPosition + groupOffset;
  var periodSeconds = 1.0 / params.vibratoFrequency;
  var periodBlicks = secondsToBlicksAt(periodSeconds, absVibratoStart, timeAxis);
  if (periodBlicks <= 0) {
    vibratoCache[onset] = null;
    return null;
  }

  var totalVibratoBlicks = vibratoLimit - vibratoStartPosition;
  var easeInBlicks = secondsToBlicksAt(params.vibratoLeftEase, absVibratoStart, timeAxis);
  var easeOutBlicks = secondsToBlicksAt(params.vibratoRightEase, vibratoLimit + groupOffset - 100, timeAxis);
  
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

  vibratoCache[onset] = config;
  return config;
}

function getVibratoValueAt(note, absoluteBlick, groupOffset, timeAxis, group) {
  var config = getVibratoConfig(note, groupOffset, timeAxis, group);
  if (!config) {
    return 0;
  }

  if (absoluteBlick < config.vibratoStartPosition || absoluteBlick > config.vibratoLimit) {
    return 0;
  }

  var relPos = absoluteBlick - config.vibratoStartPosition;
  var phase = relPos * 2 * Math.PI / config.periodBlicks + (config.params.vibratoPhase * 2 * Math.PI);
  
  var depthMult = 1.0;
  if (relPos < config.easeInBlicks && config.easeInBlicks > 0) {
    depthMult = relPos / config.easeInBlicks;
  } else if (relPos > config.totalVibratoBlicks - config.easeOutBlicks && config.easeOutBlicks > 0) {
    depthMult = Math.max(0, (config.totalVibratoBlicks - relPos) / config.easeOutBlicks);
  }

  var jitterNoise = 1.0;
  if (config.params.vibratoJitter > 0) {
    var jVal = config.params.vibratoJitter;
    var currentAbsBlick = absoluteBlick + groupOffset;
    var startAbsBlick = config.vibratoStartPosition + groupOffset;
    var relSec = timeAxis.getSecondsFromBlick(currentAbsBlick) - timeAxis.getSecondsFromBlick(startAbsBlick);
    var tFactor = relSec; 
    var noise = (Math.sin(tFactor * 13.1) * 0.4 + Math.sin(tFactor * 27.3) * 0.3 + Math.sin(tFactor * 59.1) * 0.3);
    jitterNoise = 1.0 + (noise * 0.25 * jVal);
  }

  var sinVal = Math.sin(phase);
  if (config.params.invertVibratoDirection) {
    sinVal = -sinVal;
  }

  return config.params.vibratoDepth * 0.5 * depthMult * jitterNoise * sinVal;
}

function addPitchControlsToNote(note, groupRef) {
  var params = loadNoteParameters(note);
  var group = groupRef.getTarget();
  var project = SV.getProject();
  var timeAxis = project.getTimeAxis();
  var groupOffset = groupRef.getTimeOffset();

  var noteOnset = note.getOnset();
  var noteDuration = note.getDuration();
  var noteEnd = noteOnset + noteDuration;
  var basePitch = note.getPitch();

  var absOnset = noteOnset + groupOffset;
  var transitionOffsetBlicks = secondsToBlicksAt(params.pitchTransitionOffset, absOnset, timeAxis);
  var transitionPoint = noteOnset + transitionOffsetBlicks;

  var rangeStart = Math.max(0, noteOnset - SV.QUARTER / 4);
  var previousNote = findPreviousNote(note, group);
  if (previousNote) {
    if (previousNote.getEnd() === noteOnset) {
      rangeStart = previousNote.getOnset();
    } else {
      rangeStart = Math.max(rangeStart, previousNote.getEnd());
    }
  }

  var durationRightOfCurrentBlicks = secondsToBlicksAt(params.pitchTransitionDurationRight, noteEnd + groupOffset, timeAxis);

  var rangeEnd = noteEnd;
  var nextNote = findNextNote(note, group);
  if (nextNote && nextNote.getOnset() === noteEnd && (nextNote.getPitch() - basePitch) !== 0) {
    var nextNoteParams = loadNoteParameters(nextNote);
    var nextNoteTransitionOffsetBlicks = secondsToBlicksAt(nextNoteParams.pitchTransitionOffset, nextNote.getOnset() + groupOffset, timeAxis);
    var nextNoteTransitionPoint = nextNote.getOnset() + nextNoteTransitionOffsetBlicks;
    rangeEnd = Math.min(rangeEnd, nextNoteTransitionPoint - durationRightOfCurrentBlicks - 1);
  }

  transitionPoint = Math.max(transitionPoint, rangeStart);
  transitionPoint = Math.min(transitionPoint, rangeEnd);

  var prevParams = previousNote ? loadNoteParameters(previousNote) : null;
  var prevDurationRightSec = prevParams ? prevParams.pitchTransitionDurationRight : 0.07;
  var prevDepthRightSmt = prevParams ? prevParams.pitchTransitionDepthRight : 0.15;

  var rawDurationLeftBlicks = secondsToBlicksAt(prevDurationRightSec, transitionPoint + groupOffset, timeAxis);
  var maxLeftSpace = transitionPoint - rangeStart;
  var durationLeftBlicks = Math.max(0, Math.min(rawDurationLeftBlicks, maxLeftSpace));

  var rawDurationRightBlicks = secondsToBlicksAt(params.pitchTransitionDurationLeft, transitionPoint + groupOffset, timeAxis);
  var maxRightSpace = rangeEnd - transitionPoint;
  var durationRightBlicks = Math.max(0, Math.min(rawDurationRightBlicks, maxRightSpace));

  var transitionStart = transitionPoint - durationLeftBlicks;
  var transitionEnd = transitionPoint + durationRightBlicks;

  var pitchDiff = previousNote ? (previousNote.getPitch() - basePitch) : 0;
  if (previousNote && previousNote.getEnd() === noteOnset && pitchDiff !== 0 && (durationLeftBlicks > 0 || durationRightBlicks > 0)) {
    var directionLeft = pitchDiff < 0 ? -1 : 1;
    var directionRight = pitchDiff < 0 ? 1 : -1;
    var tPoints = [];
    
    var LEFT_STEPS = 8;
    if (durationLeftBlicks > 0) {
      for (var s = 0; s <= LEFT_STEPS; s++) {
        var t = s / LEFT_STEPS;
        var cosVal = Math.cos(t * Math.PI / 2);
        var baseGlide = pitchDiff * (1 - (1 - cosVal) / 2);
        var bump = prevDepthRightSmt * directionLeft * Math.pow(Math.sin(t * Math.PI), 2);
        var relPos = t * durationLeftBlicks;
        var absPos = transitionStart + relPos;
        var vibOffset = previousNote ? getVibratoValueAt(previousNote, absPos, groupOffset, timeAxis, group) : 0;
        tPoints.push([relPos, baseGlide + bump + vibOffset]);
      }
    } else {
      tPoints.push([0, pitchDiff / 2]);
    }

    var RIGHT_STEPS = 8;
    if (durationRightBlicks > 0) {
      for (var s = 1; s <= RIGHT_STEPS; s++) {
        var t = s / RIGHT_STEPS;
        var sinVal = Math.sin(t * Math.PI / 2);
        var baseGlide = (pitchDiff / 2) * (1 - sinVal);
        var bump = params.pitchTransitionDepthLeft * directionRight * Math.pow(Math.sin(t * Math.PI), 2);
        var relPos = durationLeftBlicks + t * durationRightBlicks;
        var absPos = transitionStart + relPos;
        var vibOffset = getVibratoValueAt(note, absPos, groupOffset, timeAxis, group);
        tPoints.push([relPos, baseGlide + bump + vibOffset]);
      }
    } else {
      tPoints.push([durationLeftBlicks, 0]);
    }

    var transitionCurve = SV.create("PitchControlCurve");
    transitionCurve.setPosition(transitionStart);
    transitionCurve.setPitch(basePitch);
    transitionCurve.setPoints(tPoints);
    transitionCurve.setScriptData(PITCH_CONTROL_KEYS.manualModeFlag, true);
    transitionCurve.setScriptData(PITCH_CONTROL_KEYS.ownerOnset, noteOnset);
    group.addPitchControl(transitionCurve);
  }

  var hasPrevContiguous = (previousNote && previousNote.getEnd() === noteOnset && pitchDiff !== 0);
  var transitionBound = hasPrevContiguous ? transitionEnd : noteOnset;
  var vibratoStartBlicks = secondsToBlicksAt(params.vibratoStart, absOnset, timeAxis);
  var vibratoStartPosition = Math.max(noteOnset + vibratoStartBlicks, transitionBound);

  var vibratoCurve = null;
  var hasVibrato = (params.vibratoDepth > 0 && params.vibratoFrequency > 0 && params.vibratoStart < (noteDuration / SV.QUARTER) * (timeAxis.getSecondsFromBlick(noteOnset + SV.QUARTER) - timeAxis.getSecondsFromBlick(noteOnset)));

  if (hasVibrato && vibratoStartPosition < rangeEnd) {
    var absVibratoStart = vibratoStartPosition + groupOffset;
    var periodSeconds = 1.0 / params.vibratoFrequency;
    var periodBlicks = secondsToBlicksAt(periodSeconds, absVibratoStart, timeAxis);

    if (periodBlicks > 0) {
      var vibratoPoints = [];
      var currentPosition = vibratoStartPosition;
      var stepBlicks = periodBlicks / 8;

      var minStepBlicks = secondsToBlicksAt(0.002, absVibratoStart, timeAxis);
      if (stepBlicks < minStepBlicks) {
        stepBlicks = minStepBlicks;
      }

      while (currentPosition < rangeEnd) {
        var relPos = currentPosition - vibratoStartPosition;
        var pitchOffset = getVibratoValueAt(note, currentPosition, groupOffset, timeAxis, group);
        vibratoPoints.push([relPos, pitchOffset]);
        currentPosition += stepBlicks;
      }

      if (vibratoPoints.length >= 2) {
        vibratoPoints.push([rangeEnd - vibratoStartPosition, getVibratoValueAt(note, rangeEnd, groupOffset, timeAxis, group)]);

        vibratoCurve = SV.create("PitchControlCurve");
        vibratoCurve.setPosition(vibratoStartPosition);
        vibratoCurve.setPitch(basePitch);
        vibratoCurve.setPoints(vibratoPoints);
        vibratoCurve.setScriptData(PITCH_CONTROL_KEYS.manualModeFlag, true);
        vibratoCurve.setScriptData(PITCH_CONTROL_KEYS.ownerOnset, noteOnset);
      }
    }
  }

  var flatStart = transitionBound;
  var flatEnd = (vibratoCurve !== null) ? vibratoStartPosition : rangeEnd;

  if (flatEnd > flatStart) {
    var flatCurve = SV.create("PitchControlCurve");
    flatCurve.setPosition(flatStart);
    flatCurve.setPitch(basePitch);
    flatCurve.setPoints([
      [0, 0],
      [flatEnd - flatStart, 0]
    ]);
    flatCurve.setScriptData(PITCH_CONTROL_KEYS.manualModeFlag, true);
    flatCurve.setScriptData(PITCH_CONTROL_KEYS.ownerOnset, noteOnset);
    group.addPitchControl(flatCurve);
  }

  if (vibratoCurve !== null) {
    group.addPitchControl(vibratoCurve);
  }
}

function applyToSelectedNotes(isReset) {
  vibratoCache = {};
  var editor = SV.getMainEditor();
  var selection = editor.getSelection();
  var selectedNotes = selection.getSelectedNotes();
  
  if (selectedNotes.length === 0) {
    statusTextValue.setValue("No notes selected");
    return;
  }
  
  var currentGroup = editor.getCurrentGroup();
  var group = currentGroup.getTarget();
  var newParamsToSet = loadNoteParametersFromWidgetValues();

  SV.getProject().newUndoRecord();
  
  for (var i = 0; i < selectedNotes.length; i++) {
    var note = selectedNotes[i];
    if (isReset) {
      resetNoteParameters(note);
    } else {
      saveNoteParameters(note, newParamsToSet);
    }
  }

  var notesToProcess = [];
  var processedOnsets = {};

  function collectNotes(note) {
    var onset = note.getOnset();
    if (processedOnsets[onset]) {
      return;
    }
    processedOnsets[onset] = true;
    notesToProcess.push(note);

    var previousNote = findPreviousNote(note, group);
    if (previousNote && previousNote.getEnd() === onset) {
      var prevParams = loadNoteParameters(previousNote);
      if (prevParams.enabled) {
        collectNotes(previousNote);
      }
    }

    var nextNote = findNextNote(note, group);
    if (nextNote && note.getEnd() === nextNote.getOnset()) {
      var nextParams = loadNoteParameters(nextNote);
      if (nextParams.enabled) {
        collectNotes(nextNote);
      }
    }
  }

  for (var i = 0; i < selectedNotes.length; i++) {
    collectNotes(selectedNotes[i]);
  }

  var pitchControlsToRemove = [];
  for (var i = 0; i < group.getNumPitchControls(); i++) {
    var pitchControl = group.getPitchControl(i);
    if (pitchControl.getScriptData(PITCH_CONTROL_KEYS.manualModeFlag) === true) {
      var owner = pitchControl.getScriptData(PITCH_CONTROL_KEYS.ownerOnset);
      if (owner !== undefined) {
        if (processedOnsets[owner]) {
          pitchControlsToRemove.push(i);
        }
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

  if (isReset) {
    for (var i = 0; i < notesToProcess.length; i++) {
      notesToProcess[i].setAttributes({
        "expValueX": 0,
        "expValueY": 0
      });
    }
  } else {
    for (var i = 0; i < notesToProcess.length; i++) {
      var n = notesToProcess[i];
      var params = loadNoteParameters(n);
      if (params.enabled) {
        n.setAttributes({
          "expValueX": -1,
          "expValueY": -1
        });
        addPitchControlsToNote(n, currentGroup);
      } else {
        n.setAttributes({
          "expValueX": 0,
          "expValueY": 0
        });
      }
    }
  }
  
  for (var i = 0; i < selectedNotes.length; i++) {
    selection.selectNote(selectedNotes[i]);
  }
  
  statusTextValue.setValue("Applied to " + selectedNotes.length + " note(s)");
}

function updateWidgetEnabledStates() {
  var selection = SV.getMainEditor().getSelection();
  var selectedNotes = selection.getSelectedNotes();
  if (selectedNotes.length > 0) {
    var isEnabled = controls.manualModeEnabled.value.getValue();
    for (var key in controls) {
      if (key === "manualModeEnabled") {
        controls[key].value.setEnabled(true);
      } else {
        controls[key].value.setEnabled(isEnabled);
      }
    }
  } else {
    for (var key in controls) {
      controls[key].value.setEnabled(false);
    }
  }
}

function onSelectionChanged() {
  var selection = SV.getMainEditor().getSelection();
  var selectedNotes = selection.getSelectedNotes();
  
  if (selectedNotes.length > 0) {
    var params = loadNoteParameters(selectedNotes[0]);
    updateWidgetValues(params);
    
    var enabledCount = 0;
    var mixedStatus = false;
    var firstNoteEnabled = isManualModeEnabled(selectedNotes[0]);
    
    for (var i = 0; i < selectedNotes.length; i++) {
      if (isManualModeEnabled(selectedNotes[i])) {
        enabledCount++;
      }
      if (i > 0 && isManualModeEnabled(selectedNotes[i]) !== firstNoteEnabled) {
        mixedStatus = true;
      }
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

SV.getMainEditor().getSelection().registerSelectionCallback(function(selectionType, isSelected) {
  if (selectionType == "note") {
    onSelectionChanged();
  }
});

SV.getMainEditor().getSelection().registerClearCallback(function(selectionType) {
  if (selectionType == "notes") {
    onSelectionChanged();
  }
});

var isTimeoutRunning = false;
var lastChangeTime = 0;

function debouncedApply() {
  lastChangeTime = new Date().getTime();
  if (isTimeoutRunning) {
    return;
  }
  isTimeoutRunning = true;
  runCheck();
}

function runCheck() {
  SV.setTimeout(50, function() {
    var now = new Date().getTime();
    if (now - lastChangeTime >= 150) {
      isTimeoutRunning = false;
      applyToSelectedNotes();
    } else {
      runCheck();
    }
  });
}

for (var key in controls) {
  (function(currentKey) {
    controls[currentKey].value.setValueChangeCallback(function() {
      debouncedApply();
      if (currentKey === "manualModeEnabled") {
        updateWidgetEnabledStates();
      }
    });
  })(key);
}

function getSidePanelSectionState() {
  var section = {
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
            "minValue": -2.00,
            "maxValue": 2.00,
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
            "minValue": -2.00,
            "maxValue": 2.00,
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
            "maxValue": 2.000,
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
            "minValue": 0.00,
            "maxValue": 1.00,
            "interval": 0.01,
            "value": controls.vibratoLeftEase.value,
            "width": 0.5
          },
          {
            "type": "Slider",
            "text": "Right",
            "format": "%1.2f sec",
            "minValue": 0.00,
            "maxValue": 1.00,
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
            "maxValue": 3.00,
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
            "minValue": 3.00,
            "maxValue": 8.00,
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
            "minValue": -0.500,
            "maxValue": 0.500,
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
  return section;
}
