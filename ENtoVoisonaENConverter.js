function getClientInfo() {
    return {
        "name": "EN to Voisona EN Converter",
        "category": "MysticTools",
        "author": "MysticILD",
        "versionNumber": 1,
        "minEditorVersion": 65536
    };
}

function splitWordIntoSyllables(word, numSyllables) {
    if (numSyllables <= 1) {
        return [word];
    }
    var matches = [];
    var regex = /[aeiouy]+/gi;
    var match;
    while ((match = regex.exec(word)) !== null) {
        matches.push({
            start: match.index,
            end: regex.lastIndex
        });
    }
    var syllables = [];
    if (matches.length >= numSyllables) {
        var lastIdx = 0;
        for (var i = 0; i < numSyllables - 1; i++) {
            var splitIdx = matches[i].end;
            if (splitIdx < word.length && !/[aeiouy]/i.test(word[splitIdx])) {
                if (splitIdx + 1 < word.length && !/[aeiouy]/i.test(word[splitIdx + 1])) {
                    splitIdx++;
                }
            }
            syllables.push(word.slice(lastIdx, splitIdx));
            lastIdx = splitIdx;
        }
        syllables.push(word.slice(lastIdx));
    } else {
        var len = word.length;
        var chunkSize = Math.max(1, Math.floor(len / numSyllables));
        for (var i = 0; i < numSyllables - 1; i++) {
            syllables.push(word.slice(i * chunkSize, (i + 1) * chunkSize));
        }
        syllables.push(word.slice((numSyllables - 1) * chunkSize));
    }
    return syllables;
}

function main() {
    var project = SV.getProject();
    var numTracks = project.getNumTracks();
    var totalProcessed = 0;
    SV.getProject().newUndoRecord();
    for (var t = 0; t < numTracks; t++) {
        var track = project.getTrack(t);
        var numGroups = track.getNumGroups();
        for (var g = 0; g < numGroups; g++) {
            var groupRef = track.getGroupReference(g);
            var group = groupRef.getTarget();
            var numNotes = group.getNumNotes();
            if (numNotes === 0) continue;
            var notes = [];
            for (var i = 0; i < numNotes; i++) {
                notes.push(group.getNote(i));
            }
            notes.sort(function(a, b) { return a.getOnset() - b.getOnset(); });
            var chains = [];
            var currentChain = [];
            for (var j = 0; j < notes.length; j++) {
                var note = notes[j];
                var lyric = note.getLyrics();
                if (lyric !== "+" && lyric !== "-") {
                    if (currentChain.length > 0) {
                        chains.push(currentChain);
                    }
                    currentChain = [note];
                } else if (lyric === "+") {
                    if (currentChain.length > 0) {
                        currentChain.push(note);
                    } else {
                        chains.push([note]);
                    }
                } else if (lyric === "-") {
                    if (currentChain.length > 0) {
                        chains.push(currentChain);
                    }
                    currentChain = [];
                }
            }
            if (currentChain.length > 0) {
                chains.push(currentChain);
            }
            for (var c = 0; c < chains.length; c++) {
                var chain = chains[c];
                if (chain.length <= 1) {
                    continue;
                }
                var baseNote = chain[0];
                var baseWord = baseNote.getLyrics().trim();
                var syllables = splitWordIntoSyllables(baseWord, chain.length);
                for (var s = 0; s < chain.length; s++) {
                    if (s < syllables.length) {
                        var lyricToSet = syllables[s];
                        if (s > 0 && lyricToSet.charAt(0) !== "-") {
                            lyricToSet = "-" + lyricToSet;
                        }
                        chain[s].setLyrics(lyricToSet);
                    } else {
                        chain[s].setLyrics("-");
                    }
                }
                totalProcessed++;
            }
        }
    }
    SV.showMessageBox("Success", "Processed " + totalProcessed + " note chains across the entire project!");
    SV.finish();
}
