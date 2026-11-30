// host/index.jsx
// bisik by rygh — Clean Premiere Pro ExtendScript Engine
// Universal Tick Rate: 254,016,000,000 ticks per second

var BISIK_TICKS_PER_SECOND = 254016000000;

function bisikQuantizeSecondsToTicks(seconds, ticksPerFrame) {
    var tpf = parseFloat(ticksPerFrame) || (BISIK_TICKS_PER_SECOND / 25);
    var rawTicks = seconds * BISIK_TICKS_PER_SECOND;
    var frameIndex = Math.round(rawTicks / tpf);
    var quantized = Math.round(frameIndex * tpf);
    return String(quantized);
}

if (typeof JSON !== "object") { JSON = {}; }
(function () {
    "use strict";

    function bisikEscapeJsonString(s) {
        return '"' + String(s).replace(/[\\"\u0000-\u001f]/g, function (a) {
            switch (a) {
                case '\\': return '\\\\';
                case '"': return '\\"';
                case '\b': return '\\b';
                case '\f': return '\\f';
                case '\n': return '\\n';
                case '\r': return '\\r';
                case '\t': return '\\t';
                default:
                    var hex = a.charCodeAt(0).toString(16);
                    return '\\u' + ('0000' + hex).slice(-4);
            }
        }) + '"';
    }

    if (typeof JSON.stringify !== "function") {
        JSON.stringify = function (value) {
            var t = typeof value;
            if (t !== "object" || value === null) {
                if (t === "string") return bisikEscapeJsonString(value);
                return String(value);
            } else {
                var n, v, json = [], arr = (value && value.constructor === Array);
                for (n in value) {
                    v = value[n]; t = typeof v;
                    if (value.hasOwnProperty(n)) {
                        if (t === "string") v = bisikEscapeJsonString(v);
                        else if (t === "object" && v !== null) v = JSON.stringify(v);
                        json.push((arr ? "" : bisikEscapeJsonString(n) + ':') + String(v));
                    }
                }
                return (arr ? "[" : "{") + String(json) + (arr ? "]" : "}");
            }
        };
    }
    if (typeof JSON.parse !== "function") {
        JSON.parse = function (text) {
            var cx = /[\u0000\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g;
            text = String(text);
            if (text.charCodeAt(0) === 0xFEFF) {
                text = text.slice(1);
            }
            cx.lastIndex = 0;
            if (cx.test(text)) {
                text = text.replace(cx, function (a) {
                    return "\\u" + ("0000" + a.charCodeAt(0).toString(16)).slice(-4);
                });
            }
            if (/^[\],:{}\s]*$/
                .test(text.replace(/\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g, "@")
                .replace(/"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?/g, "]")
                .replace(/(?:^|:|,)(?:\s*\[)+/g, ""))) {
                return (new Function("return (" + text + ")"))();
            }
            throw new SyntaxError("JSON.parse: Invalid or unsafe JSON syntax");
        };
    }
}());

function setMgtValue(prop, val, fontVal) {
    try {
        var cur = prop.getValue();
        if (typeof cur === "string" && cur.indexOf("textEditValue") !== -1) {
            var obj = JSON.parse(cur);
            var safeVal = String(val).replace(/\r\n/g, "\r").replace(/\n/g, "\r");
            obj.textEditValue = safeVal;
            if (obj.fontTextRunLength) {
                obj.fontTextRunLength = [safeVal.length];
            }
            if (fontVal) {
                var cleanFont = String(fontVal).trim();
                try {
                    obj.fontEditValue = [cleanFont];
                    obj.capPropFontEdit = true;
                    if (obj.fonteditinfo) {
                        obj.fonteditinfo.fontEditValue = cleanFont;
                        obj.fonteditinfo.capPropFontEdit = true;
                    }
                } catch (fErr) {}
            }
            try {
                prop.setValue(JSON.stringify(obj), true);
                return;
            } catch (setErr) {
                try {
                    delete obj.fontEditValue;
                    delete obj.capPropFontEdit;
                    if (obj.fonteditinfo) {
                        delete obj.fonteditinfo.fontEditValue;
                    }
                    prop.setValue(JSON.stringify(obj), true);
                    return;
                } catch (cleanErr) {}
            }
        }
    } catch (e) {}
    try {
        var fallbackVal = String(val).replace(/\r\n/g, "\r").replace(/\n/g, "\r");
        prop.setValue(fallbackVal, true);
    } catch (err) {}
}

function bisikGetActiveSequence() {
    var seq = app.project.activeSequence;
    if (seq) return seq;
    return null;
}

function bisikCalculateSequenceMetrics(seq) {
    var metrics = {
        width: 1920,
        height: 1080,
        isPortrait: false,
        profile: "FHD (1920×1080)",
        baseScale: 100,
        fps: 25.0
    };

    if (!seq) return metrics;

    var w = 0, h = 0;
    try { w = parseInt(seq.frameSizeHorizontal, 10); } catch (e) {}
    try { h = parseInt(seq.frameSizeVertical, 10); } catch (e) {}

    if (w > 0 && h > 0) {
        metrics.width = w;
        metrics.height = h;
        metrics.isPortrait = (h > w);

        if (metrics.isPortrait) {
            metrics.baseScale = Math.round((w / 1080) * 100);
            if (w >= 2160) {
                metrics.profile = "4K Vertical (" + w + "×" + h + " 9:16)";
            } else {
                metrics.profile = "Vertical (" + w + "×" + h + " 9:16)";
            }
        } else {
            if (h >= 2160) {
                metrics.profile = (w >= 4096) ? ("4K DCI (" + w + "×" + h + ")") : ("4K UHD (" + w + "×" + h + ")");
                metrics.baseScale = Math.round((h / 1080) * 100);
            } else if (h === 1080 && w === 1920) {
                metrics.profile = "FHD (1920×1080)";
                metrics.baseScale = 100;
            } else {
                metrics.profile = w + "×" + h;
                metrics.baseScale = Math.round((h / 1080) * 100);
            }
        }
    }

    metrics.scalePercent = metrics.baseScale;
    metrics.scaleFactor = metrics.baseScale / 100;

    try {
        var ticksPerSecond = 254016000000;
        if (seq.timebase && parseFloat(seq.timebase) > 0) {
            var rawFps = ticksPerSecond / parseFloat(seq.timebase);
            metrics.fps = Math.round(rawFps * 100) / 100;
        }
    } catch (fpsErr) {}

    return metrics;
}

function bisikCalculateCaptionPosition(metrics, posMode, isDualLine) {
    var targetX = 0.5;
    var targetY = 0.85;

    var mode = String(posMode || "bottom").toLowerCase();
    if (mode === "top") {
        targetY = (metrics && metrics.isPortrait) ? 0.16 : 0.14;
    } else if (mode === "center") {
        targetY = 0.50;
    } else {
        // Bottom placement: compensate if 2-line mode to preserve title-safe margin
        if (metrics && metrics.isPortrait) {
            targetY = isDualLine ? 0.74 : 0.77;
        } else {
            targetY = isDualLine ? 0.82 : 0.85;
        }
    }

    return [targetX, targetY];
}

function getSequenceTracksInfo() {
    var seq = bisikGetActiveSequence();
    if (!seq) return JSON.stringify({ error: "No active sequence found." });

    var metrics = bisikCalculateSequenceMetrics(seq);

    var audioTracks = [];
    for (var i = 0; i < seq.audioTracks.numTracks; i++) {
        var aTrack = seq.audioTracks[i];
        var isMuted = false;
        var isTargeted = false;
        try { isMuted = aTrack.isMuted(); } catch (e) {}
        try { isTargeted = aTrack.isTargeted(); } catch (e) {}
        var selectedCount = 0;
        for (var c = 0; c < aTrack.clips.numItems; c++) {
            if (aTrack.clips[c].isSelected()) selectedCount++;
        }
        audioTracks.push({
            index: i,
            name: aTrack.name || ("Audio " + (i + 1)),
            clipCount: aTrack.clips.numItems,
            selectedCount: selectedCount,
            isMuted: isMuted,
            isTargeted: isTargeted
        });
    }

    var videoTracks = [];
    for (var j = 0; j < seq.videoTracks.numTracks; j++) {
        var vTrack = seq.videoTracks[j];
        var isVMuted = false;
        try { isVMuted = vTrack.isMuted(); } catch (e) {}
        videoTracks.push({
            index: j,
            name: vTrack.name || ("Video " + (j + 1)),
            clipCount: vTrack.clips.numItems,
            isMuted: isVMuted
        });
    }

    var seqId = "";
    try { if (seq.sequenceID) seqId = String(seq.sequenceID); } catch (idErr) {}
    if (!seqId) { try { seqId = String(seq.name || ""); } catch (nErr) {} }

    return JSON.stringify({
        sequenceId: seqId,
        sequenceName: seq.name,
        resolution: metrics.width + "×" + metrics.height,
        isPortrait: metrics.isPortrait,
        profile: metrics.profile,
        scalePercent: metrics.scalePercent,
        fps: metrics.fps,
        audioTracks: audioTracks,
        videoTracks: videoTracks
    });
}

function bisikFindSequenceByClip(clip) {
    if (!clip || !app || !app.project || !app.project.sequences) return null;
    var pItem = null;
    try { pItem = clip.projectItem; } catch (e) {}
    if (!pItem) return null;
    var targetName = "";
    var targetNodeId = "";
    try { if (pItem.name) targetName = String(pItem.name); } catch (e1) {}
    try { if (pItem.nodeId) targetNodeId = String(pItem.nodeId); } catch (e3) {}

    for (var s = 0; s < app.project.sequences.numSequences; s++) {
        var cand = app.project.sequences[s];
        if (!cand) continue;
        try {
            if (targetNodeId && cand.projectItem && String(cand.projectItem.nodeId) === targetNodeId) {
                return cand;
            }
        } catch (nErr) {}
        try {
            if (targetName && String(cand.name) === targetName) {
                return cand;
            }
        } catch (nmErr) {}
    }
    return null;
}

function bisikScoreNestedAudioTrack(trkName, trackIndex, totalDur) {
    var score = Math.min(totalDur, 60) - (trackIndex * 0.01);
    var lower = String(trkName || "").toLowerCase();
    if (/dialog|vocal|voice|mic|speech|\bvo\b|talk/.test(lower)) score += 500;
    if (/music|bgm|sfx|sound fx|ambience|foley/.test(lower)) score -= 400;
    return score;
}

function bisikCollectSequenceAudioWindow(seqObj, winStart, winEnd, parentTimelineOffset, parentRatio, outClips, depth) {
    if (!seqObj || !seqObj.audioTracks || depth > 4) return 0;
    var bestScore = -1e9;
    var bestClips = null;
    var bestUnresolved = 0;

    for (var a = 0; a < seqObj.audioTracks.numTracks; a++) {
        var trk = seqObj.audioTracks[a];
        if (!trk || !trk.clips) continue;
        try { if (trk.isMuted && trk.isMuted()) continue; } catch (mErr) {}

        var trackClips = [];
        var trackUnresolved = 0;
        var trackDur = 0;

        for (var i = 0; i < trk.clips.numItems; i++) {
            var c = trk.clips[i];
            if (!c) continue;
            try { if (c.disabled) continue; } catch (disErr) {}

            var s0 = c.start.seconds;
            var e0 = c.end.seconds;
            if (e0 <= winStart || s0 >= winEnd) continue;

            var cIn = c.inPoint.seconds;
            var cOut = c.outPoint.seconds;
            var tlDur = e0 - s0;
            var srcDur = cOut - cIn;
            var localRatio = (tlDur > 0 && srcDur > 0) ? (srcDur / tlDur) : 1.0;

            if (s0 < winStart) {
                cIn += (winStart - s0) * localRatio;
                s0 = winStart;
            }
            if (e0 > winEnd) {
                cOut -= (e0 - winEnd) * localRatio;
                e0 = winEnd;
            }

            var mappedTlStart = parentTimelineOffset + ((s0 - winStart) / parentRatio);
            var mappedTlEnd = parentTimelineOffset + ((e0 - winStart) / parentRatio);
            var combinedRatio = parentRatio * localRatio;
            trackDur += Math.max(0, e0 - s0);

            var mPath = "";
            try { if (c.projectItem) mPath = c.projectItem.getMediaPath(); } catch (pErr) {}

            if (mPath && cOut > cIn) {
                trackClips.push({
                    mediaPath: mPath,
                    timelineStart: mappedTlStart,
                    timelineEnd: mappedTlEnd,
                    inPoint: cIn,
                    outPoint: cOut,
                    speedRatio: combinedRatio
                });
            } else {
                var subSeq = bisikFindSequenceByClip(c);
                if (subSeq) {
                    trackUnresolved += bisikCollectSequenceAudioWindow(subSeq, cIn, cOut, mappedTlStart, combinedRatio, trackClips, depth + 1);
                } else {
                    trackUnresolved++;
                }
            }
        }

        if (trackClips.length > 0 || trackUnresolved > 0) {
            var trkName = "";
            try { trkName = trk.name || ""; } catch (tnErr) {}
            var score = bisikScoreNestedAudioTrack(trkName, a, trackDur);
            if (trackClips.length === 0) score -= 1000;
            if (bestClips === null || score > bestScore) {
                bestScore = score;
                bestClips = trackClips;
                bestUnresolved = trackUnresolved;
            }
        }
    }

    if (bestClips) {
        for (var k = 0; k < bestClips.length; k++) {
            outClips.push(bestClips[k]);
        }
        return bestUnresolved;
    }
    return 0;
}

function bisikCollectTrackClips(track, trackIdx, rangeMode, seqIn, seqOut, clipList) {
    var unresolved = 0;
    for (var i = 0; i < track.clips.numItems; i++) {
        var clip = track.clips[i];
        if (!clip) continue;
        try { if (clip.disabled) continue; } catch (disErr) {}
        if (rangeMode === "selected" && !clip.isSelected()) continue;

        var cStart = clip.start.seconds;
        var cEnd = clip.end.seconds;
        var cIn = clip.inPoint.seconds;
        var cOut = clip.outPoint.seconds;

        var origTimelineDur = cEnd - cStart;
        var origSourceDur = cOut - cIn;
        var speedRatio = (origTimelineDur > 0 && origSourceDur > 0) ? (origSourceDur / origTimelineDur) : 1.0;

        if (rangeMode === "inout") {
            if (cEnd <= seqIn || cStart >= seqOut) continue;

            if (cStart < seqIn) {
                var startDelta = seqIn - cStart;
                cIn += (startDelta * speedRatio);
                cStart = seqIn;
            }
            if (cEnd > seqOut) {
                var endDelta = cEnd - seqOut;
                cOut -= (endDelta * speedRatio);
                cEnd = seqOut;
            }
        }

        var mediaPath = "";
        try {
            if (clip.projectItem) {
                mediaPath = clip.projectItem.getMediaPath();
            }
        } catch (e) {}

        if (mediaPath && cOut > cIn) {
            clipList.push({
                mediaPath: mediaPath,
                timelineStart: cStart,
                timelineEnd: cEnd,
                inPoint: cIn,
                outPoint: cOut,
                speedRatio: speedRatio,
                trackIndex: trackIdx
            });
        } else {
            var nestedSeq = bisikFindSequenceByClip(clip);
            if (nestedSeq && cOut > cIn) {
                var nestedClips = [];
                unresolved += bisikCollectSequenceAudioWindow(nestedSeq, cIn, cOut, cStart, speedRatio, nestedClips, 1);
                for (var nc = 0; nc < nestedClips.length; nc++) {
                    nestedClips[nc].trackIndex = trackIdx;
                    clipList.push(nestedClips[nc]);
                }
            } else {
                unresolved++;
            }
        }
    }
    return unresolved;
}

function getTrackAudioClipsByRange(trackIndex, rangeMode) {
    try {
        var seq = bisikGetActiveSequence();
        if (!seq) return JSON.stringify({ error: "No active sequence found." });

        var tIdx = parseInt(trackIndex, 10);
        var seqIn = seq.getInPointAsTime().seconds;
        var seqOut = seq.getOutPointAsTime().seconds;
        var hasInOut = (seqIn >= 0 && seqOut > seqIn && seqOut < 86400);

        if (rangeMode === "inout" && !hasInOut) {
            return JSON.stringify({ error: "Set In & Out points on the timeline first (I / O)." });
        }

        var clipList = [];
        var unsupportedCount = 0;

        if (tIdx === -1) {
            for (var a = 0; a < seq.audioTracks.numTracks; a++) {
                var aTrack = seq.audioTracks[a];
                if (!aTrack || !aTrack.clips || aTrack.clips.numItems === 0) continue;
                try { if (aTrack.isMuted && aTrack.isMuted()) continue; } catch (mErr) {}
                unsupportedCount += bisikCollectTrackClips(aTrack, a, rangeMode, seqIn, seqOut, clipList);
            }
            if (clipList.length === 0 && unsupportedCount === 0) {
                return JSON.stringify({ error: "All unmuted audio tracks are empty." });
            }
        } else {
            var track = (!isNaN(tIdx) && tIdx >= 0 && tIdx < seq.audioTracks.numTracks) ? seq.audioTracks[tIdx] : null;
            if (!track || track.clips.numItems === 0) {
                return JSON.stringify({ error: "Selected audio track is empty." });
            }
            unsupportedCount += bisikCollectTrackClips(track, tIdx, rangeMode, seqIn, seqOut, clipList);
        }

        if (clipList.length === 0) {
            if (unsupportedCount > 0) {
                return JSON.stringify({
                    error: "Selected clips are multicam or synthetic audio without source media files. Please Render and Replace audio or export track before transcribing."
                });
            }
            return JSON.stringify({ error: "No audio clips found in the selected range." });
        }

        return JSON.stringify({ clips: clipList, unsupportedCount: unsupportedCount });
    } catch (audioErr) {
        return JSON.stringify({ error: "ExtendScript Error in getTrackAudioClipsByRange: " + (audioErr.message || String(audioErr)) });
    }
}

function getPlayheadPosition() {
    var seq = bisikGetActiveSequence();
    if (!seq) return "-1";
    var pos = seq.getPlayerPosition();
    return pos ? String(pos.seconds) : "-1";
}

function bisikGetPlayheadSeconds() {
    return getPlayheadPosition();
}

function setPlayheadPosition(secondsVal) {
    var seq = bisikGetActiveSequence();
    if (!seq) return "false";
    var ticksPerSecond = 254016000000;
    var targetTicks = Math.round(parseFloat(secondsVal) * ticksPerSecond).toString();
    seq.setPlayerPosition(targetTicks);
    return "true";
}

function bisikSetPlayheadSeconds(secondsVal) {
    return setPlayheadPosition(secondsVal);
}

function bisikGetSequenceInfo() {
    return getSequenceTracksInfo();
}

function bisikGetAudioClipsForTrack(trackIndex) {
    return getTrackAudioClipsByRange(trackIndex, "entire");
}

function bisikIsBisikCaptionClip(clip) {
    if (!clip) return false;
    try {
        var n = clip.name || "";
        if (n.indexOf("bisik_") === 0) return true;
    } catch (e) {}
    try {
        var comp = clip.getMGTComponent();
        if (comp && comp.properties) {
            for (var i = 0; i < comp.properties.numItems; i++) {
                if (comp.properties[i].displayName === "WordTimingJSON") return true;
            }
        }
    } catch (e2) {}
    return false;
}

function bisikCountClearable(videoTrackIndex) {
    try {
        var seq = bisikGetActiveSequence();
        if (!seq) return JSON.stringify({ error: "No active sequence found." });

        var vIdx = parseInt(videoTrackIndex, 10);
        if (isNaN(vIdx) || vIdx < 0 || vIdx >= seq.videoTracks.numTracks) {
            return JSON.stringify({ error: "Target video track index is invalid." });
        }

        var videoCount = 0;
        var vTrack = seq.videoTracks[vIdx];
        if (vTrack) {
            for (var i = 0; i < vTrack.clips.numItems; i++) {
                if (bisikIsBisikCaptionClip(vTrack.clips[i])) videoCount++;
            }
        }

        return JSON.stringify({ videoCount: videoCount, total: videoCount });
    } catch (cntErr) {
        return JSON.stringify({ error: "ExtendScript Error in bisikCountClearable: " + (cntErr.message || String(cntErr)) });
    }
}

function clearTargetTracks(videoTrackIndex) {
    try {
        var seq = bisikGetActiveSequence();
        if (!seq) return JSON.stringify({ error: "No active sequence found." });

        var vIdx = parseInt(videoTrackIndex, 10);
        if (isNaN(vIdx) || vIdx < 0 || vIdx >= seq.videoTracks.numTracks) {
            return JSON.stringify({ error: "Target video track index is invalid." });
        }

        var removedVideo = 0;
        var vTrack = seq.videoTracks[vIdx];
        if (vTrack) {
            for (var i = vTrack.clips.numItems - 1; i >= 0; i--) {
                var vClip = vTrack.clips[i];
                if (bisikIsBisikCaptionClip(vClip)) {
                    vClip.remove(false, false);
                    removedVideo++;
                }
            }
        }

        return JSON.stringify({ success: true, removedVideo: removedVideo });
    } catch (clrErr) {
        return JSON.stringify({ error: "ExtendScript Error in clearTargetTracks: " + (clrErr.message || String(clrErr)) });
    }
}

function bisikReadTextFile(p) {
    var f = new File(p);
    f.encoding = "UTF-8";
    if (!f.exists) return null;
    if (!f.open("r")) return null;
    var txt = f.read();
    f.close();
    return txt;
}

function bisikInsertPayload(payload) {
    try {
        if (!payload || typeof payload !== "object") {
            return JSON.stringify({ error: "Invalid payload object." });
        }
        var mogrtPath = payload.mogrtPath;
        var segments = payload.segments || payload.chunks || [];
        var targetVideoTrackIndex = (payload.videoTrackIndex !== undefined && payload.videoTrackIndex !== null) ? parseInt(payload.videoTrackIndex, 10) : 1;
        if (isNaN(targetVideoTrackIndex) || targetVideoTrackIndex < 0) targetVideoTrackIndex = 1;

        var seq = bisikGetActiveSequence();
        if (!seq) return JSON.stringify({ error: "Active sequence not found." });

        // Safety: ensure target video track is unmuted so captions are immediately visible
        var targetTrack = (seq.videoTracks && seq.videoTracks[targetVideoTrackIndex]) ? seq.videoTracks[targetVideoTrackIndex] : null;
        if (targetTrack) {
            try {
                if (targetTrack.isMuted && targetTrack.isMuted()) {
                    targetTrack.setMute(0);
                }
            } catch (mErr) {}
        }

        var ticksPerSecond = 254016000000;
        var ticksPerFrame = 0;
        if (seq.timebase) {
            ticksPerFrame = parseFloat(seq.timebase);
        }
        if (!ticksPerFrame || isNaN(ticksPerFrame) || ticksPerFrame <= 0) {
            ticksPerFrame = ticksPerSecond / 25;
        }

        var metrics = bisikCalculateSequenceMetrics(seq);
        var insertedCount = 0;

        for (var i = 0; i < segments.length; i++) {
            var seg = segments[i];
            var startTicks = bisikQuantizeSecondsToTicks(seg.start, ticksPerFrame);
            var endTicks = bisikQuantizeSecondsToTicks(seg.end, ticksPerFrame);
            if (parseFloat(endTicks) <= parseFloat(startTicks)) {
                endTicks = String(Math.round(parseFloat(startTicks) + ticksPerFrame));
            }

            var clipMogrt = (seg && seg.mogrtPath) ? seg.mogrtPath : mogrtPath;
            var newTrackItem = null;
            try {
                newTrackItem = seq.importMGT(clipMogrt, startTicks, targetVideoTrackIndex, 0);
            } catch (importErr) {
                return JSON.stringify({ error: "Failed to import MOGRT (" + clipMogrt + "): " + (importErr.message || String(importErr)) });
            }

            if (newTrackItem) {
                try {
                    var rawName = newTrackItem.name || "caption";
                    newTrackItem.name = (rawName.indexOf("bisik_") === 0) ? rawName : ("bisik_" + rawName);
                } catch (e) {}
                try {
                    var endTime = new Time();
                    endTime.ticks = endTicks;
                    newTrackItem.end = endTime;
                } catch (timeErr) {}

                // Compute exact target position and scale for current sequence
                var posMode = seg.posMode || payload.posMode || "bottom";
                var isDualLine = (typeof seg.isDualLine === "boolean") ? seg.isDualLine : (payload && payload.isDualLine);
                var coords = bisikCalculateCaptionPosition(metrics, posMode, isDualLine);
                var userScale = Number(seg.textScale || payload.textScale || 100);
                var targetScale = Math.round(metrics.baseScale * (userScale / 100));

                if (newTrackItem.components) {
                    try {
                        for (var cIdx = 0; cIdx < newTrackItem.components.numItems; cIdx++) {
                            var motionComp = newTrackItem.components[cIdx];
                            var mMatch = motionComp ? (motionComp.matchName || "") : "";
                            var mDisp = motionComp ? (motionComp.displayName || "") : "";
                            if (mMatch === "ADBE Motion" || mMatch === "AE.ADBE Motion" || mDisp === "Motion") {
                                for (var prIdx = 0; prIdx < motionComp.properties.numItems; prIdx++) {
                                    var pr = motionComp.properties[prIdx];
                                    var prMatch = pr ? (pr.matchName || "") : "";
                                    var prDisp = pr ? (pr.displayName || "") : "";
                                    if (prMatch === "ADBE Scale" || prMatch === "AE.ADBE Scale" || prDisp === "Scale") {
                                        try { pr.setValue(targetScale, true); } catch (scErr) {}
                                    } else if (prMatch === "ADBE Position" || prMatch === "AE.ADBE Position" || prDisp === "Position") {
                                        try { pr.setValue(coords, true); } catch (posErr) {}
                                    }
                                }
                            }
                        }
                    } catch (motionErr) {}
                }

                try {
                    var components = newTrackItem.getMGTComponent();
                    if (components && components.properties.numItems >= 2) {
                        var textProp = null;
                        var jsonProp = null;

                        for (var p = 0; p < components.properties.numItems; p++) {
                            var prop = components.properties[p];
                            var dName = prop.displayName || "";

                            if (dName === "CaptionText") {
                                textProp = prop;
                            } else if (dName === "WordTimingJSON" || dName.indexOf("Timing") !== -1) {
                                jsonProp = prop;
                            }
                        }

                        // Fallback matching definition.json order across all 21 MOGRTs: [0]=WordTimingJSON, [1]=CaptionText
                        if (!jsonProp && components.properties.numItems >= 1) jsonProp = components.properties[0];
                        if (!textProp && components.properties.numItems >= 2) textProp = components.properties[1];

                        if (textProp) setMgtValue(textProp, seg.text, seg.font || payload.fontName);
                        if (jsonProp) setMgtValue(jsonProp, seg.wordTimingJson);
                    }
                } catch (mgtErr) {}
                insertedCount++;
            }
        }

        return JSON.stringify({
            success: true,
            inserted: insertedCount
        });
    } catch (globalInsertErr) {
        return JSON.stringify({
            error: "ExtendScript Error in bisikInsertPayload: " + (globalInsertErr.message || String(globalInsertErr))
        });
    }
}

function bisikInjectFromFile(payloadPath) {
    try {
        var txt = bisikReadTextFile(payloadPath);
        if (txt === null) return JSON.stringify({ error: "Cannot read payload file: " + payloadPath });
        if (txt.charCodeAt(0) === 0xFEFF) {
            txt = txt.slice(1);
        }
        var payload;
        try { payload = JSON.parse(txt); }
        catch (e) { return JSON.stringify({ error: "Payload JSON is invalid: " + (e.message || String(e)) }); }
        return bisikInsertPayload(payload);
    } catch (globalInjectErr) {
        return JSON.stringify({ error: "ExtendScript Error in bisikInjectFromFile: " + (globalInjectErr.message || String(globalInjectErr)) });
    }
}

function insertBisikClips(payloadStr) {
    var rawStr = payloadStr;
    if (typeof rawStr === "string") {
        try {
            rawStr = decodeURIComponent(rawStr);
        } catch (e) {}
    }
    var payload = (typeof rawStr === "object" && rawStr !== null) ? rawStr : JSON.parse(rawStr);
    return bisikInsertPayload(payload);
}

function bisikGetActiveSequenceId() {
    var seq = bisikGetActiveSequence();
    if (!seq) return JSON.stringify({ error: "No active sequence found." });
    var seqId = "";
    try {
        if (seq.sequenceID) seqId = String(seq.sequenceID);
    } catch (idErr) {}
    if (!seqId) {
        try { seqId = String(seq.name || "default_seq"); } catch (nErr) { seqId = "unknown_seq"; }
    }
    var vCount = 0;
    var aCount = 0;
    try { if (seq.videoTracks) vCount = seq.videoTracks.numTracks; } catch (vErr) {}
    try { if (seq.audioTracks) aCount = seq.audioTracks.numTracks; } catch (aErr) {}
    return JSON.stringify({
        sequenceId: seqId,
        sequenceName: seq.name || "",
        videoTrackCount: vCount,
        audioTrackCount: aCount
    });
}

function bisikRangeHasForeignClip(track, startSec, endSec, ownPrefix) {
    if (!track || !track.clips) return false;
    for (var i = 0; i < track.clips.numItems; i++) {
        var c = track.clips[i];
        if (!c || !c.start || !c.end) continue;
        if (c.end.seconds <= startSec || c.start.seconds >= endSec) continue;
        if (!bisikIsBisikCaptionClip(c)) return true;
    }
    return false;
}

function bisikPrecheckTarget(videoTrackIndex, startSec, endSec) {
    try {
        var seq = bisikGetActiveSequence();
        if (!seq) return JSON.stringify({ error: "No active sequence found. Please open a sequence timeline in Premiere Pro." });

        var vIdx = parseInt(videoTrackIndex, 10);
        if (isNaN(vIdx) || vIdx < 0 || vIdx >= seq.videoTracks.numTracks) {
            return JSON.stringify({ error: "Target video track index (" + vIdx + ") is invalid for \"" + (seq.name || "active sequence") + "\" (only " + seq.videoTracks.numTracks + " video track). Click Refresh or select an available track." });
        }

        // Real collision check: verify if video track already contains footage in [startSec, endSec]
        var sSec = parseFloat(startSec);
        var eSec = parseFloat(endSec);
        if (!isNaN(sSec) && !isNaN(eSec) && eSec > sSec) {
            var vTrack = seq.videoTracks[vIdx];
            if (vTrack && bisikRangeHasForeignClip(vTrack, sSec, eSec, "bisik_")) {
                return JSON.stringify({
                    valid: false,
                    conflict: true,
                    error: "Target track already contains non-caption clips in this time range. Please select an empty video track to avoid overwriting footage."
                });
            }
        }

        return JSON.stringify({ valid: true });
    } catch (precheckErr) {
        return JSON.stringify({ error: "ExtendScript Error in bisikPrecheckTarget: " + (precheckErr.message || String(precheckErr)) });
    }
}

// Backward compatibility alias
function bisikInjectSubtitles(encodedJsonPayload) {
    return insertBisikClips(encodedJsonPayload);
}
