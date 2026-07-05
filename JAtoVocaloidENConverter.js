function getClientInfo() {
    return {
        "name": "JA to Vocaloid EN Converter",
        "category": "MysticTools",
        "author": "MysticILD",
        "versionNumber": 1,
        "minEditorVersion": 65536
    };
}

var JP_MAP = {
    "a": "Q",
    "i": "i:",
    "u": "u:",
    "e": "e",
    "o": "O:",
    "N": "N",
    "w": "w",
    "v": "v",
    "y": "j",
    "s": "s",
    "sh": "S",
    "j": "dZ",
    "z": "z",
    "h": "h",
    "f": "f",
    "ch": "tS",
    "ry": "r j",
    "ky": "k j",
    "py": "p j",
    "dy": "d j",
    "ty": "t j",
    "ny": "n j",
    "hy": "h j",
    "my": "m j",
    "gy": "g j",
    "by": "b j",
    "n": "n",
    "m": "m",
    "r": "r",
    "cl": "Sil"
};

var PLOSIVES = {
    "p": { "start": "ph", "end": "p" },
    "t": { "start": "th", "end": "t" },
    "k": { "start": "kh", "end": "k" },
    "b": { "start": "bh", "end": "b" },
    "d": { "start": "dh", "end": "d" },
    "g": { "start": "gh", "end": "g" }
};

var VOWELS = [
    "Q", "{", "V", "O:", "aU", "aI", "e", "@r", "eI", "I", "i:",
    "@U", "OI", "U", "u:", "@", "Q@", "e@", "I@", "U@", "O@"
];

function splitPhonemeTail(phonemeStr) {
    if (!phonemeStr) return { "head": "", "tail": "" };
    var parts = phonemeStr.split(" ");
    var lastVowelIdx = -1;
    for (var i = 0; i < parts.length; i++) {
        if (VOWELS.indexOf(parts[i]) !== -1) {
            lastVowelIdx = i;
        }
    }
    if (lastVowelIdx === -1) return { "head": phonemeStr, "tail": "" };
    return {
        "head": parts.slice(0, lastVowelIdx + 1).join(" "),
        "tail": parts.slice(lastVowelIdx + 1).join(" ")
    };
}

function translateToXsampa(phonesStr, isSyllableStart) {
    if (!phonesStr) return "";
    phonesStr = phonesStr.replace(/\s+/g, " ").trim();
    var phones = phonesStr.split(" ");
    var result = [];
    for (var i = 0; i < phones.length; i++) {
        var clean = phones[i].toLowerCase();
        if (PLOSIVES[clean]) {
            result.push((i === 0 && isSyllableStart) ? PLOSIVES[clean].start : PLOSIVES[clean].end);
        } else if (clean === "ts") {
            result.push((i === 0 && isSyllableStart) ? "th s" : "t s");
        } else {
            result.push(JP_MAP[clean] || clean);
        }
    }
    return result.join(" ");
}

function main() {
    if (typeof SV.getPhonemesForGroup !== "function") {
        SV.showMessageBox("Error", "This script requires Synthesizer V Studio 1.8.0 or higher.");
        return;
    }
    var project = SV.getProject();
    project.newUndoRecord();
    var numTracks = project.getNumTracks();
    var totalProcessed = 0;
    for (var t = 0; t < numTracks; t++) {
        var track = project.getTrack(t);
        var numGroups = track.getNumGroups();
        for (var g = 0; g < numGroups; g++) {
            var groupRef = track.getGroupReference(g);
            var group = groupRef.getTarget();
            var numNotes = group.getNumNotes();
            if (numNotes === 0) continue;
            var autoPhonemes = SV.getPhonemesForGroup(groupRef);
            var autoPhMap = {};
            var notes = [];
            for (var i = 0; i < numNotes; i++) {
                var n = group.getNote(i);
                notes.push(n);
                if (autoPhonemes) {
                    var key = n.getOnset() + "_" + n.getPitch();
                    autoPhMap[key] = autoPhonemes[i];
                }
            }
            notes.sort(function(a, b) { return a.getOnset() - b.getOnset(); });
            var chains = [];
            var currentChain = [];
            for (var j = 0; j < notes.length; j++) {
                var note = notes[j];
                var lyric = note.getLyrics();
                if (lyric !== "-") {
                    if (currentChain.length > 0) chains.push(currentChain);
                    currentChain = [note];
                } else {
                    if (currentChain.length > 0) {
                        currentChain.push(note);
                    } else {
                        chains.push([note]);
                    }
                }
            }
            if (currentChain.length > 0) chains.push(currentChain);
            for (var c = 0; c < chains.length; c++) {
                var chain = chains[c];
                var headNote = chain[0];
                var lyric = headNote.getLyrics();
                if (lyric === "-") {
                    headNote.setPhonemes("-");
                    totalProcessed++;
                    continue;
                }
                var key = headNote.getOnset() + "_" + headNote.getPitch();
                var rawPh = autoPhMap[key] || "";
                var userPh = headNote.getPhonemes();
                if (userPh && userPh !== "") {
                    rawPh = userPh;
                }
                var isSyllableStart = (lyric !== "+");
                var xsampa = translateToXsampa(rawPh, isSyllableStart);
                if (chain.length === 1) {
                    headNote.setPhonemes(xsampa);
                } else {
                    var split = splitPhonemeTail(xsampa);
                    headNote.setPhonemes(split.head);
                    for (var m = 1; m < chain.length - 1; m++) {
                        chain[m].setPhonemes("-");
                        totalProcessed++;
                    }
                    var lastNote = chain[chain.length - 1];
                    if (split.tail !== "") {
                        lastNote.setPhonemes("- " + split.tail);
                    } else {
                        lastNote.setPhonemes("-");
                    }
                    totalProcessed++;
                }
                totalProcessed++;
            }
        }
    }
    SV.showMessageBox("Success", "Processed " + totalProcessed + " notes across the entire project!\nPhonemes locked to English Vocaloid X-SAMPA.");
    SV.finish();
}
