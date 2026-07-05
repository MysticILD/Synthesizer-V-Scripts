function getClientInfo() {
    return {
        "name": "EN to Vocaloid JA Converter",
        "category": "MysticTools",
        "author": "MysticILD",
        "versionNumber": 5,
        "minEditorVersion": 65536
    };
}

var WIKI_MAP = {
    "aa": "a",
    "ae": "a",
    "ah": "a",
    "ao": "o",
    "aw": "a M",
    "ay": "a i",
    "eh": "e",
    "er": "a",
    "ey": "e i",
    "ih": "i",
    "iy": "i",
    "ow": "o M",
    "oy": "o i",
    "uh": "M",
    "uw": "M",
    "ch": "tS",
    "dh": "d",
    "f": "p\\",
    "hh": "h",
    "jh": "dZ",
    "m": "m",
    "n": "n",
    "ng": "N",
    "r": "4",
    "s": "s",
    "sh": "S",
    "th": "s",
    "v": "p\\",
    "w": "w",
    "y": "j",
    "z": "z",
    "zh": "dZ",
    "ax": "a",
    "dx": "d",
    "cl": "Sil",
    "tr": "t 4",
    "dr": "d 4",
    "ts": "ts",
    "dz": "dz"
};

var ARPABET_VOWELS = {
    "aa": true,
    "ae": true,
    "ah": true,
    "ao": true,
    "aw": true,
    "ax": true,
    "ay": true,
    "eh": true,
    "er": true,
    "ey": true,
    "ih": true,
    "iy": true,
    "ow": true,
    "oy": true,
    "uh": true,
    "uw": true
};

var PLOSIVES = {
    "p": { "start": "p", "end": "p" },
    "t": { "start": "t", "end": "t" },
    "k": { "start": "k", "end": "k" },
    "b": { "start": "b", "end": "b" },
    "d": { "start": "d", "end": "d" },
    "g": { "start": "g", "end": "g" }
};

var LIQUIDS = {
    "l": { "start": "4", "end": "4" }
};

var VOWELS = ["a", "i", "M", "e", "o"];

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
    var vowelIdx = -1;
    for (var i = 0; i < phones.length; i++) {
        var clean = phones[i].replace(/[0-9]/g, "").toLowerCase();
        if (ARPABET_VOWELS[clean]) {
            vowelIdx = i;
            break;
        }
    }
    for (var i = 0; i < phones.length; i++) {
        var clean = phones[i].replace(/[0-9]/g, "").toLowerCase();
        if (ARPABET_VOWELS[clean]) {
            result.push(WIKI_MAP[clean] || clean);
            continue;
        }
        var isOnset = (vowelIdx === -1 || i < vowelIdx);
        if (clean === "r") {
            if (isOnset) {
                var vClean = (vowelIdx !== -1) ? phones[vowelIdx].replace(/[0-9]/g, "").toLowerCase() : "";
                if (vClean === "uw" || vClean === "uh") {
                    result.push("4");
                } else if (vClean === "aa" || vClean === "ah" || vClean === "aw" || vClean === "ay" || vClean === "ao" || vClean === "ow" || vClean === "oy") {
                    result.push("w");
                } else {
                    result.push("M");
                }
            } else {
                result.push("M");
            }
        } else if (clean === "l") {
            if (isOnset) {
                result.push("4");
            } else {
                result.push("M");
            }
        } else if (clean === "dh") {
            if (isOnset) {
                result.push("d");
            } else {
                result.push("z");
            }
        } else if (clean === "ng") {
            if (isOnset) {
                result.push("n");
            } else {
                result.push("N");
            }
        } else if (clean === "w") {
            if (isOnset) {
                var vClean = (vowelIdx !== -1) ? phones[vowelIdx].replace(/[0-9]/g, "").toLowerCase() : "";
                if (vClean === "uw" || vClean === "uh") {
                    // Discard
                } else if (vClean === "ow" || vClean === "oy" || vClean === "ao") {
                    result.push("M");
                } else {
                    result.push("w");
                }
            } else {
                result.push("M");
            }
        } else if (clean === "y") {
            if (isOnset) {
                var vClean = (vowelIdx !== -1) ? phones[vowelIdx].replace(/[0-9]/g, "").toLowerCase() : "";
                if (vClean === "iy" || vClean === "ih") {
                    // Discard
                } else if (vClean === "eh" || vClean === "ey") {
                    result.push("i");
                } else {
                    result.push("j");
                }
            } else {
                result.push("i");
            }
        } else if (PLOSIVES[clean]) {
            result.push((i === 0 && isSyllableStart) ? PLOSIVES[clean].start : PLOSIVES[clean].end);
        } else {
            result.push(WIKI_MAP[clean] || clean);
        }
    }
    return result.join(" ");
}

function forceLettersToXsampa(text, isSyllableStart) {
    var clean = text.toLowerCase().replace(/[^a-z]/g, "");
    if (!clean) return "";
    var res = [];
    for (var i = 0; i < clean.length; i++) {
        var c = clean[i];
        if (c === "a") res.push("a");
        else if (c === "e") res.push("e");
        else if (c === "i" || c === "y") res.push("i");
        else if (c === "o") res.push("o");
        else if (c === "u") res.push("M");
        else if (c === "c" || c === "k" || c === "q") res.push((i === 0 && isSyllableStart) ? "k" : "k");
        else if (c === "p") res.push((i === 0 && isSyllableStart) ? "p" : "p");
        else if (c === "t") res.push((i === 0 && isSyllableStart) ? "t" : "t");
        else if (c === "b") res.push((i === 0 && isSyllableStart) ? "b" : "b");
        else if (c === "d") res.push((i === 0 && isSyllableStart) ? "d" : "d");
        else if (c === "g") res.push((i === 0 && isSyllableStart) ? "g" : "g");
        else if (c === "l") res.push((i === 0 && isSyllableStart) ? "4" : "4");
        else if (WIKI_MAP[c]) res.push(WIKI_MAP[c]);
    }
    var hasVowel = false;
    for (var j = 0; j < res.length; j++) {
        if (VOWELS.indexOf(res[j]) !== -1) hasVowel = true;
    }
    if (!hasVowel) res.unshift("M");
    return res.join(" ");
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
                var xsampa = "";
                if (rawPh !== "") {
                    xsampa = translateToXsampa(rawPh, isSyllableStart);
                } else {
                    xsampa = forceLettersToXsampa(lyric, isSyllableStart);
                }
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
                if (lyric.indexOf("-") !== -1 && lyric !== "-") {
                    headNote.setLyrics(lyric.replace(/-/g, ""));
                }
                totalProcessed++;
            }
        }
    }
    SV.showMessageBox("Success", "Processed " + totalProcessed + " notes across the entire project!\nPhonemes locked to Japanese Vocaloid X-SAMPA.");
    SV.finish();
}
