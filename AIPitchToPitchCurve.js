function getClientInfo() {
  return {
    "name": "AI Pitch to Pitch Curve",
    "category": "MysticTools",
    "author": "MysticILD",
    "versionNumber": 1,
    "minEditorVersion": 131329
  };
}

function findPrevNoteInGroup(group, note) {
  var idx = note.getIndexInParent();
  return idx > 0 ? group.getNote(idx - 1) : null;
}

function findNextNoteInGroup(group, note) {
  var idx = note.getIndexInParent();
  return idx < group.getNumNotes() - 1 ? group.getNote(idx + 1) : null;
}

function isContiguous(noteA, noteB) {
  if (!noteA || !noteB) return false;
  return Math.abs(noteB.getOnset() - noteA.getEnd()) <= 10;
}

function removePointsInRange(param, startBlick, endBlick) {
  if (!param) return;
  if (typeof param.remove === "function") {
    param.remove(startBlick, endBlick);
  }
}

function main() {
  var editor = SV.getMainEditor();
  if (!editor) {
    SV.finish();
    return;
  }

  var groupRef = editor.getCurrentGroup();
  if (!groupRef) {
    SV.showMessageBox("AI Pitch to Pitch Curve", "No active note group found. Please open a note group in the Piano Roll.");
    SV.finish();
    return;
  }

  var group = groupRef.getTarget();
  if (!group || group.getNumNotes() === 0) {
    SV.showMessageBox("AI Pitch to Pitch Curve", "No notes found in the current group.");
    SV.finish();
    return;
  }

  if (typeof SV.getComputedPitchForGroup !== "function") {
    SV.showMessageBox("AI Pitch to Pitch Curve", "The getComputedPitchForGroup API is not supported in this version of Synthesizer V Studio. Please update to version 2.1.1 or later.");
    SV.finish();
    return;
  }

  var selection = editor.getSelection();
  var selectedNotes = selection.getSelectedNotes();
  var targetNotes = [];

  if (selectedNotes.length > 0) {
    var groupUUID = group.getUUID();
    for (var i = 0; i < selectedNotes.length; i++) {
      var parentGroup = selectedNotes[i].getParent();
      if (parentGroup && parentGroup.getUUID() === groupUUID) {
        targetNotes.push(selectedNotes[i]);
      }
    }
  }

  if (targetNotes.length === 0) {
    var confirmed = SV.showOkCancelBox(
      "AI Pitch to Pitch Curve",
      "No notes selected. Do you want to convert all notes in the current group?"
    );
    if (!confirmed) {
      SV.finish();
      return;
    }
    for (var i = 0; i < group.getNumNotes(); i++) {
      targetNotes.push(group.getNote(i));
    }
  }

  if (targetNotes.length === 0) {
    SV.finish();
    return;
  }

  targetNotes.sort(function(a, b) {
    return a.getOnset() - b.getOnset();
  });

  var phrases = [];
  var currentPhrase = [];
  for (var i = 0; i < targetNotes.length; i++) {
    var n = targetNotes[i];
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
  if (currentPhrase.length > 0) {
    phrases.push(currentPhrase);
  }

  var INTERVAL = Math.max(1, Math.round(SV.QUARTER / 96));
  var LEAD_MARGIN = Math.round(SV.QUARTER / 8);
  var phrasesData = [];

  for (var p = 0; p < phrases.length; p++) {
    var pNotes = phrases[p];
    var firstNote = pNotes[0];
    var lastNote = pNotes[pNotes.length - 1];
    var phraseOnset = firstNote.getOnset();
    var phraseEnd = lastNote.getEnd();

    var prevNoteInGroup = findPrevNoteInGroup(group, firstNote);
    var sampleStart = phraseOnset;
    if (prevNoteInGroup) {
      if (Math.abs(phraseOnset - prevNoteInGroup.getEnd()) <= 10) {
        sampleStart = phraseOnset;
      } else {
        sampleStart = Math.max(prevNoteInGroup.getEnd(), phraseOnset - LEAD_MARGIN);
      }
    } else {
      sampleStart = Math.max(0, phraseOnset - LEAD_MARGIN);
    }

    var nextNoteInGroup = findNextNoteInGroup(group, lastNote);
    var sampleEnd = phraseEnd;
    if (nextNoteInGroup) {
      if (Math.abs(nextNoteInGroup.getOnset() - phraseEnd) <= 10) {
        sampleEnd = phraseEnd;
      } else {
        sampleEnd = Math.min(nextNoteInGroup.getOnset(), phraseEnd + LEAD_MARGIN);
      }
    } else {
      sampleEnd = phraseEnd + LEAD_MARGIN;
    }

    var durBlicks = sampleEnd - sampleStart;
    var numFrames = Math.max(2, Math.ceil(durBlicks / INTERVAL) + 1);
    var absStart = groupRef.getTimeOffset() + sampleStart;

    var rawPitch = SV.getComputedPitchForGroup(groupRef, absStart, INTERVAL, numFrames);

    if (!rawPitch || rawPitch.length === 0) {
      SV.showMessageBox("AI Pitch to Pitch Curve", "Pitch computation is still in progress. Please wait a moment for AI pitch calculation to finish and try again.");
      SV.finish();
      return;
    }

    var firstValid = -1;
    var lastValid = -1;
    for (var k = 0; k < rawPitch.length; k++) {
      var val = rawPitch[k];
      if (val !== null && val !== undefined && isFinite(Number(val))) {
        if (firstValid === -1) firstValid = k;
        lastValid = k;
      }
    }

    if (firstValid === -1 || lastValid < firstValid) {
      firstValid = 0;
      lastValid = numFrames - 1;
      rawPitch = [];
      for (var k = 0; k < numFrames; k++) {
        var currentBlick = sampleStart + k * INTERVAL;
        var notePitch = firstNote.getPitch();
        for (var nIdx = 0; nIdx < pNotes.length; nIdx++) {
          if (currentBlick >= pNotes[nIdx].getOnset() && currentBlick <= pNotes[nIdx].getEnd()) {
            notePitch = pNotes[nIdx].getPitch();
            break;
          }
        }
        rawPitch.push(notePitch);
      }
    }

    var cleanedPitch = [];
    for (var k = 0; k < rawPitch.length; k++) {
      cleanedPitch.push(rawPitch[k]);
    }

    for (var k = firstValid + 1; k < lastValid; k++) {
      var cur = cleanedPitch[k];
      if (cur === null || cur === undefined || !isFinite(Number(cur))) {
        var nextV = k + 1;
        while (nextV <= lastValid && (cleanedPitch[nextV] === null || cleanedPitch[nextV] === undefined || !isFinite(Number(cleanedPitch[nextV])))) {
          nextV++;
        }
        var prevVal = Number(cleanedPitch[k - 1]);
        var nextVal = (nextV <= lastValid) ? Number(cleanedPitch[nextV]) : prevVal;
        var gapLen = nextV - (k - 1);
        for (var fill = k; fill < nextV; fill++) {
          var ratio = (fill - (k - 1)) / gapLen;
          cleanedPitch[fill] = prevVal + (nextVal - prevVal) * ratio;
        }
        k = nextV - 1;
      }
    }

    var curveStartBlick = sampleStart + firstValid * INTERVAL;
    var basePitch = Math.round(Number(cleanedPitch[firstValid]));
    var points = [];
    for (var k = firstValid; k <= lastValid; k++) {
      var relTime = (k - firstValid) * INTERVAL;
      var relPitch = Number(cleanedPitch[k]) - basePitch;
      points.push([relTime, relPitch]);
    }

    phrasesData.push({
      sampleStart: sampleStart,
      sampleEnd: sampleEnd,
      curveStart: curveStartBlick,
      basePitch: basePitch,
      points: points
    });
  }

  SV.getProject().newUndoRecord();

  var pitchControlsToRemove = [];
  var numControls = group.getNumPitchControls();

  for (var i = 0; i < numControls; i++) {
    var pc = group.getPitchControl(i);
    if (!pc) continue;

    var pcStart = pc.getPosition();
    var pcEnd = pcStart;
    if (typeof pc.getPoints === "function") {
      var pts = pc.getPoints();
      if (pts && pts.length > 0) {
        pcEnd = pcStart + pts[pts.length - 1][0];
      }
    }

    for (var p = 0; p < phrasesData.length; p++) {
      var pData = phrasesData[p];
      if (pcEnd >= pData.sampleStart && pcStart <= pData.sampleEnd) {
        pitchControlsToRemove.push(i);
        break;
      }
    }
  }

  for (var i = pitchControlsToRemove.length - 1; i >= 0; i--) {
    group.removePitchControl(pitchControlsToRemove[i]);
  }

  var pitchParam = group.getParameter("pitchDelta");
  if (pitchParam) {
    for (var p = 0; p < phrasesData.length; p++) {
      removePointsInRange(pitchParam, phrasesData[p].sampleStart, phrasesData[p].sampleEnd);
    }
  }

  var curvesAdded = 0;
  for (var p = 0; p < phrasesData.length; p++) {
    var pData = phrasesData[p];
    if (pData.points.length >= 2) {
      var curve = SV.create("PitchControlCurve");
      curve.setPosition(pData.curveStart);
      curve.setPitch(pData.basePitch);
      curve.setPoints(pData.points);
      group.addPitchControl(curve);
      curvesAdded++;
    }
  }

  try {
    for (var i = 0; i < targetNotes.length; i++) {
      selection.selectNote(targetNotes[i]);
    }
  } catch (e) {}

  SV.showMessageBox(
    "AI Pitch to Pitch Curve",
    "Successfully converted AI pitch to " + curvesAdded + " pitch curve(s) across " + targetNotes.length + " note(s).\nAll old pitch controls in the selected range have been replaced."
  );

  SV.finish();
}
