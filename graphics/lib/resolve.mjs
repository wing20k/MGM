// DaVinci Resolve: adds finished exports to a project's media pool (and, if asked, puts
// them on the open timeline), and reads the timeline's markers for timings (and removes
// them after, if asked). Uses Resolve's
// own Lua runner (fuscript), so nothing else needs installing. Resolve Studio only,
// with Preferences › System › General › External scripting using: Local.
// A status check is one pgrep and, if Resolve is running, one short fuscript run.
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { timecodeAfter } from "../src/mgm/timecode.mjs";

const run = promisify(execFile);
const FUSCRIPT =
  process.env.MGM_FUSCRIPT ?? "/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/fuscript";

// Prints tab-separated lines the server reads back. Arguments come in through
// the environment, so file names never need quoting into the script.
const CONNECT = `
local function out(...) print(table.concat({...}, "\\t")) end
local resolve = Resolve()
if not resolve then out("STATE", "no-scripting") return end
local project = resolve:GetProjectManager():GetCurrentProject()
if not project then out("STATE", "no-project") return end
local mp = project:GetMediaPool()
local current = mp:GetCurrentFolder()
`;

// Frames from a timecode, at the timeline's frame rate rounded (as Resolve counts them
// in a non-drop timecode).
const FRAMES = `
local function frames(tc, fps)
  local h, m, s, f = tostring(tc or ""):match("(%d+)[:;](%d+)[:;](%d+)[:;](%d+)")
  if not h then return nil end
  local r = math.floor(fps + 0.5)
  return ((tonumber(h) * 60 + tonumber(m)) * 60 + tonumber(s)) * r + tonumber(f)
end
`;

// Source timecodes, for clips' transcripts. A drop-frame one (it has a semicolon) skips the first two frame numbers of
// each minute but every tenth (four at 60), so they're put back when it's counted, and skipped when it's written.
const SOURCE_TC = `
local function sourceFrames(tc, fps)
  local h, m, s, f = tostring(tc or ""):match("(%d+)[:;](%d+)[:;](%d+)[:;](%d+)")
  if not h then return nil end
  local r = math.floor(fps + 0.5)
  local mins = tonumber(h) * 60 + tonumber(m)
  local n = (mins * 60 + tonumber(s)) * r + tonumber(f)
  if tostring(tc):find(";") then n = n - math.floor(r / 15 + 0.5) * (mins - math.floor(mins / 10)) end
  return n
end
local function sourceTc(n, fps, drop)
  local r = math.floor(fps + 0.5)
  if drop then
    local d = math.floor(r / 15 + 0.5)
    local ten, one = r * 600 - 9 * d, r * 60 - d
    local tens, left = math.floor(n / ten), n % ten
    n = n + 9 * d * tens
    if left >= r * 60 then n = n + d * (1 + math.floor((left - r * 60) / one)) end
  end
  local s = math.floor(n / r)
  return string.format("%02d:%02d:%02d%s%02d", math.floor(s / 3600), math.floor(s / 60) % 60, s % 60, drop and ";" or ":", n % r)
end
`;

// The open timeline, if there is one: its id and name, frame rate, start timecode and
// the playhead as frames from its start.
const STATUS = `${CONNECT}${FRAMES}
out("STATE", "ok")
out("PROJECT", project:GetUniqueId(), project:GetName())
out("FOLDER", current:GetUniqueId(), current:GetName())
local tl = project:GetCurrentTimeline()
if tl then
  -- "29.97 DF" and the like: the number at the front
  local fps = tonumber(string.match(tostring(tl:GetSetting("timelineFrameRate") or ""), "^[%d%.]+")) or 30
  local now, start = frames(tl:GetCurrentTimecode(), fps), frames(tl:GetStartTimecode(), fps)
  out("TIMELINE", tl:GetUniqueId(), tl:GetName())
  out("FPS", tostring(fps))
  out("START", tl:GetStartTimecode() or "")
  out("SIZE", tostring(tl:GetSetting("timelineResolutionWidth") or ""), tostring(tl:GetSetting("timelineResolutionHeight") or ""))
  if now and start then out("PLAYHEAD", tostring(now - start)) end
end
`;

// Imports into the folder chosen when the export was queued, then puts back the
// folder the editor has selected now.
// A graphic's moments as markers on its clip (25 Nov 2026, docs/plan-clip-markers.md): MGM_MOMENTS, one a line,
// "<seconds>\t<name>"; each is a Lavender marker tagged "mgm-moment" in the clip's own frames, so a trim leaves it on
// its moment. A timeline clip copies its media pool clip's markers only when it's placed, so both get them. Resolve's
// DeleteMarkerByCustomData removes one marker at a time, so the app's come off one by one; others are left alone.
const MOMENTS_LUA = `
local moments = {}
for line in (os.getenv("MGM_MOMENTS") or ""):gmatch("[^\\n]+") do
  local sec, name = line:match("^([%d%.]+)\t(.*)$")
  if sec then table.insert(moments, { tonumber(sec), name }) end
end
local function hasMoments(o)
  for _, m in pairs(o and o:GetMarkers() or {}) do if m.customData == "mgm-moment" then return true end end
  return false
end
local function clearMoments(o)
  local gone = 0
  for f, m in pairs(o and o:GetMarkers() or {}) do
    if m.customData == "mgm-moment" and o:DeleteMarkerAtFrame(f) then gone = gone + 1 end
  end
  return gone
end
-- On \`o\` (a timeline clip or a media pool clip), in the frames of \`mpi\`, its file: the app's old ones off first.
local function putMoments(o, mpi)
  if not o or #moments == 0 then return 0 end
  clearMoments(o)
  local fps = tonumber(mpi:GetClipProperty("FPS")) or 30
  local last = (tonumber(mpi:GetClipProperty("Frames")) or 1) - 1
  local n = 0
  for _, mo in ipairs(moments) do
    local f = math.max(0, math.min(last, math.floor(mo[1] * fps + 0.5)))
    if o:AddMarker(f, "Lavender", mo[2], "A moment in the graphic (Motion Graphics Maker)", 1, "mgm-moment") then n = n + 1 end
  end
  return n
end
`;

const ADD = `${CONNECT}${MOMENTS_LUA}
-- MGM_MARKERS_ON: the export asked for markers on its clip. A new version replacing clips that have the app's
-- markers swaps them for its own moments either way, as the times may have changed.
local markersOn = os.getenv("MGM_MARKERS_ON") == "1"
local marked = 0
-- Sliding the footage under a side panel (21 Nov 2026). MGM_SLIDE: where the footage's centre is ("seconds:x,…" from
-- the start of the panel's file); MGM_SLIDE_ON: make one for a newly placed panel (a new version remakes any already
-- under it either way); MGM_COMP: a scratch .comp file; MGM_LABELS: the app's file labels, so its own clips aren't
-- taken for footage. The copy of the covered footage is marked (customData "mgm-slide") so it can be found again.
local slideKeys = {}
for sec, x in (os.getenv("MGM_SLIDE") or ""):gmatch("([%d%.]+):([%d%.]+)") do table.insert(slideKeys, { tonumber(sec), tonumber(x) }) end
local slideOn = os.getenv("MGM_SLIDE_ON") == "1" and #slideKeys > 0
-- A file with sound (MGM_SOUND, 23 Dec 2026) has it on an audio track of its own from A2 down, linked to the picture:
-- one that's free, unlocked, switched on and stereo, or a new one. A1 is left for what's said.
local soundOn = os.getenv("MGM_SOUND") == "1"
local function putSound(tl, clip, video)
  local from, to = video:GetStart(), video:GetEnd()
  local track
  for i = 2, tl:GetTrackCount("audio") do
    if not track and not tl:GetIsTrackLocked("audio", i) and tl:GetIsTrackEnabled("audio", i) and tl:GetTrackSubType("audio", i) == "stereo" then
      track = i
      for _, it in ipairs(tl:GetItemListInTrack("audio", i) or {}) do
        if it:GetStart() < to and it:GetEnd() > from then track = nil break end
      end
    end
  end
  if not track then
    if not tl:AddTrack("audio", "stereo") then return "sound-no-track" end
    track = tl:GetTrackCount("audio")
    tl:SetTrackName("audio", track, "Graphics sound")
  end
  local placed = mp:AppendToTimeline({ { mediaPoolItem = clip, trackIndex = track, recordFrame = from, mediaType = 2 } })
  if not placed or #placed == 0 then return "sound-failed" end
  placed[1]:SetClipColor("Teal")
  tl:SetClipsLinked({ video, placed[1] }, true)
  return "ok", track
end
-- The sound that goes with a clip on the timeline: from the same file, starting where it does.
local function soundsOf(tl, item)
  local list, mpi = {}, item:GetMediaPoolItem()
  if not soundOn or not mpi then return list end
  for i = 1, tl:GetTrackCount("audio") do
    for _, it in ipairs(tl:GetItemListInTrack("audio", i) or {}) do
      local m = it:GetMediaPoolItem()
      if m and m:GetUniqueId() == mpi:GetUniqueId() and it:GetStart() == item:GetStart() then table.insert(list, it) end
    end
  end
  return list
end
local labels = {}
for l in (os.getenv("MGM_LABELS") or ""):gmatch("[^|]+") do labels[l] = true end
local function isSlideCopy(item)
  local ok, m = pcall(function() return item:GetMarkerByCustomData("mgm-slide") end)
  return ok and type(m) == "table" and next(m) ~= nil
end
local function isOurs(item)
  local mpi = item:GetMediaPoolItem()
  local name = mpi and (mpi:GetClipProperty("File Name") or "") or ""
  local label = name:match("^(%a+)_.+_v%d+%.mov$")
  return (label and labels[label]) or isSlideCopy(item)
end
-- The lowest unlocked, switched-on track from lo to hi with nothing from..to.
local function freeTrack(tl, from, to, lo, hi)
  for i = lo, hi do
    if not tl:GetIsTrackLocked("video", i) and tl:GetIsTrackEnabled("video", i) then
      local free = true
      for _, it in ipairs(tl:GetItemListInTrack("video", i) or {}) do
        if it:GetStart() < to and it:GetEnd() > from then free = false break end
      end
      if free then return i end
    end
  end
end
-- The top clip under frame \`at\` below track \`below\` that isn't the app's: the shot a panel there covers.
local function footageUnder(tl, at, below)
  for i = below - 1, 1, -1 do
    if tl:GetIsTrackEnabled("video", i) then
      for _, it in ipairs(tl:GetItemListInTrack("video", i) or {}) do
        if it:GetStart() <= at and at < it:GetEnd() and it:GetMediaPoolItem() and it:GetClipEnabled() and not isOurs(it) then return it, i end
      end
    end
  end
end
-- Copies the footage under \`panel\` (on track pTrack) onto a free track between them and moves it with the panel.
-- → "ok", or why not.
local function slideUnder(tl, panel, pTrack)
  local from, to = panel:GetStart(), panel:GetEnd()
  local footage, fTrack = footageUnder(tl, from, pTrack)
  if not footage then return "slide-no-footage" end
  if footage:GetEnd() < to then return "slide-footage-changes" end
  local cTrack = freeTrack(tl, from, to, fTrack + 1, pTrack - 1)
  if not cTrack then return "slide-no-track" end
  -- The copy's in and out are in the footage's own frames, which can be another rate from the timeline's.
  local tf = tonumber(tl:GetSetting("timelineFrameRate")) or 30
  local mf = tonumber(footage:GetMediaPoolItem():GetClipProperty("FPS")) or tf
  local srcIn = math.floor((footage:GetLeftOffset() + from - footage:GetStart()) * mf / tf + 0.5)
  local srcLen = math.ceil((to - from) * mf / tf)
  local ph = tl:GetCurrentTimecode()
  local made = mp:AppendToTimeline({ { mediaPoolItem = footage:GetMediaPoolItem(), startFrame = srcIn, endFrame = srcIn + srcLen, trackIndex = cTrack, recordFrame = from, mediaType = 1 } })
  if ph then tl:SetCurrentTimecode(ph) end
  local copy = made and made[1]
  if not copy then return "slide-copy-failed" end
  if copy:GetEnd() > to then copy:SetRightOffset(copy:GetRightOffset() + copy:GetEnd() - to) end
  copy:AddMarker(0, "Cream", "Footage slide", "Moves with the side panel above it (Motion Graphics Maker). Delete this clip to undo it.", 1, "mgm-slide")
  pcall(function() footage:CopyGrades({ copy }) end)
  local function wait(sec)
    if bmd and bmd.wait then bmd.wait(sec) else os.execute("sleep " .. tostring(sec)) end
  end
  local function refetchCopy()
    for _, it in ipairs(tl:GetItemListInTrack("video", cTrack) or {}) do
      if it:GetStart() == from then return it end
    end
    return copy
  end
  local function abortSlide(reason, detail)
    pcall(function() tl:DeleteClips({ refetchCopy() }) end)
    if detail then out("SLIDE_ERR", detail) end
    return reason
  end
  -- Resolve won't add a Fusion comp to a newly appended clip straight away (often ~1.5s later),
  -- so retry briefly until the clip is ready.
  local comp = nil
  for attempt = 1, 20 do
    comp = copy:AddFusionComp() or copy:GetFusionCompByIndex(1)
    if comp then break end
    wait(0.25)
    copy = refetchCopy()
  end
  if not comp then
    local page = tostring(resolve:GetCurrentPage() or "?")
    local ctype = tostring(footage:GetMediaPoolItem():GetClipProperty("Type") or "?")
    local cname = tostring(footage:GetName() or "?")
    return abortSlide(page ~= "edit" and page ~= "fusion" and "slide-wrong-page" or "slide-comp-failed", "AddFusionComp nil after retries (page=" .. page .. ", type=" .. ctype .. ", clip=" .. cname .. ")")
  end
  comp:Lock()
  local mi = comp:FindTool("MediaIn1") or (comp:GetToolList(false, "MediaIn") or {})[1]
  local mo = comp:FindTool("MediaOut1") or (comp:GetToolList(false, "MediaOut") or {})[1]
  local tr = comp:AddTool("Transform", 1, 1)
  if not mi or not mo or not tr then
    comp:Unlock()
    return abortSlide("slide-comp-failed", "missing Fusion tools (mi=" .. tostring(mi ~= nil) .. ", mo=" .. tostring(mo ~= nil) .. ", tr=" .. tostring(tr ~= nil) .. ")")
  end
  tr.Input = mi.Output
  mo.Input = tr.Output
  tr:AddModifier("Center", "XYPath")
  local rs, re = comp:GetAttrs().COMPN_RenderStart, comp:GetAttrs().COMPN_RenderEnd
  local span = math.max(1, copy:GetEnd() - copy:GetStart() - 1)
  local fileStart = from - panel:GetLeftOffset() -- where the panel's file starts, if its start is trimmed
  for _, k in ipairs(slideKeys) do
    local at = fileStart + k[1] * tf
    tr.Center[rs + math.floor((at - from) * (re - rs) / span * 100 + 0.5) / 100] = { k[2], 0.5 }
  end
  comp:Unlock()
  local compPath = os.getenv("MGM_COMP")
  if not comp:Save(compPath) then
    return abortSlide("slide-save-failed", "comp:Save failed for " .. tostring(compPath))
  end
  if not copy:ImportFusionComp(compPath) then
    return abortSlide("slide-import-failed", "ImportFusionComp failed for " .. tostring(compPath))
  end
  return "ok"
end
-- Any slide copies under a panel (on tracks below it, starting where it starts), removed so a new one can be made.
local function removeSlides(tl, panel, pTrack)
  local gone = 0
  for i = 1, pTrack - 1 do
    local these = {}
    for _, it in ipairs(tl:GetItemListInTrack("video", i) or {}) do
      if it:GetStart() == panel:GetStart() and isSlideCopy(it) then table.insert(these, it) end
    end
    if #these > 0 and tl:DeleteClips(these) then gone = gone + #these end
  end
  return gone
end

if os.getenv("MGM_PROJECT") ~= "" and project:GetUniqueId() ~= os.getenv("MGM_PROJECT") then out("STATE", "other-project") return end

-- A new version replaces the earlier ones (MGM_EARLIER, one path a line) wherever they
-- are in this project's media pool, so every timeline using them shows the new one.
-- Their clips on timelines that ran to the end of the old file are fitted to the new
-- one's length, never past the start of the next clip on the track; ones trimmed
-- shorter keep their trim unless the new file ends sooner.
local earlier = {}
for line in (os.getenv("MGM_EARLIER") or ""):gmatch("[^\\n]+") do earlier[line] = true end
-- The clip an earlier version was replaced in, when it still has to go on the timeline (below).
local replacedClip
if next(earlier) then
  local found, foundIn = {}, nil
  local function scan(folder)
    for _, c in ipairs(folder:GetClipList() or {}) do
      if earlier[c:GetClipProperty("File Path") or ""] then
        table.insert(found, c)
        foundIn = foundIn or folder
      end
    end
    for _, sub in ipairs(folder:GetSubFolderList() or {}) do scan(sub) end
  end
  scan(mp:GetRootFolder())
  if #found > 0 then
    local ids, was = {}, found[1]:GetName()
    for _, c in ipairs(found) do ids[c:GetUniqueId()] = true end
    local uses = {}
    for t = 1, project:GetTimelineCount() do
      local tl = project:GetTimelineByIndex(t)
      for i = 1, tl:GetTrackCount("video") do
        local list = tl:GetItemListInTrack("video", i) or {}
        for _, it in ipairs(list) do
          local mpi = it:GetMediaPoolItem()
          if mpi and ids[mpi:GetUniqueId()] then
            local nextStart
            for _, o in ipairs(list) do
              if o:GetStart() >= it:GetEnd() and (not nextStart or o:GetStart() < nextStart) then nextStart = o:GetStart() end
            end
            table.insert(uses, { item = it, toEnd = math.abs(it:GetRightOffset()) < 0.5, nextStart = nextStart, tl = tl, track = i })
          end
        end
      end
    end
    -- Timed to a new start on the timeline it's to go on (MGM_MOVE: from markers or what's said), where it's used once
    -- somewhere else: that clip comes off the timeline (its file stays) and the new version goes on at the new start,
    -- below, with its slide (23 Nov 2026). Used there more than once, or from the playhead, it's replaced in place.
    local wantTl, moving = os.getenv("MGM_TIMELINE") or "", nil
    if wantTl ~= "" and os.getenv("MGM_MOVE") == "1" then
      local here = {}
      for _, u in ipairs(uses) do if u.tl:GetUniqueId() == wantTl then table.insert(here, u) end end
      local at = here[1] and here[1].tl:GetStartFrame() + tonumber(os.getenv("MGM_AT"))
      if #here == 1 and math.abs(here[1].item:GetStart() - at) > 1 then moving = here[1] end
    end
    if moving then
      for k, u in ipairs(uses) do if u == moving then table.remove(uses, k) break end end
    end
    local hadPool, hadUse = {}, {}
    for _, c in ipairs(found) do hadPool[c] = hasMoments(c) end
    for _, u in ipairs(uses) do hadUse[u] = hasMoments(u.item) end
    local carry = moving and hasMoments(moving.item)
    local replaced = 0
    for _, c in ipairs(found) do if c:ReplaceClip(os.getenv("MGM_FILE")) then replaced = replaced + 1 end end
    if replaced == 0 then out("STATE", "replace-failed") return end
    if moving then
      removeSlides(moving.tl, moving.item, moving.track)
      local gone = soundsOf(moving.tl, moving.item)
      table.insert(gone, moving.item)
      moving.tl:DeleteClips(gone)
    end
    local cut = 0
    for _, u in ipairs(uses) do
      local it = u.item
      local left = it:GetRightOffset() -- frames of the new file after the clip's end (negative: past its end)
      if u.toEnd or left < 0 then
        local endAt = it:GetEnd() + left
        if u.nextStart and endAt > u.nextStart then endAt = u.nextStart cut = cut + 1 end
        local sounds = soundsOf(u.tl, it)
        if endAt ~= it:GetEnd() then it:SetRightOffset(left - (endAt - it:GetEnd())) end
        for _, s in ipairs(sounds) do
          if s:GetEnd() ~= endAt then s:SetRightOffset(s:GetRightOffset() - (endAt - s:GetEnd())) end
        end
      end
    end
    for _, c in ipairs(found) do
      if markersOn or hadPool[c] or carry then putMoments(c, c) end
    end
    for _, u in ipairs(uses) do
      if markersOn or hadUse[u] then marked = marked + (putMoments(u.item, u.item:GetMediaPoolItem()) > 0 and 1 or 0) end
    end
    markersOn = markersOn or carry
    -- Slides under the panel are remade for the new version (its length may have changed), and made where asked for,
    -- on the open timeline (copies can only be added to it).
    local slid, slideWhy = 0, nil
    if #slideKeys > 0 then
      local open = project:GetCurrentTimeline()
      for _, u in ipairs(uses) do
        if open and u.tl:GetUniqueId() == open:GetUniqueId() then
          local had = removeSlides(u.tl, u.item, u.track)
          if had > 0 or slideOn then
            local r = slideUnder(u.tl, u.item, u.track)
            if r == "ok" then slid = slid + 1 else slideWhy = slideWhy or r end
          end
        end
      end
    end
    out("STATE", "ok")
    out("FOLDER", foundIn:GetUniqueId(), foundIn:GetName())
    out("PROJECT", project:GetUniqueId(), project:GetName())
    out("REPLACED", tostring(replaced), tostring(#uses), tostring(cut), was)
    if moving then out("MOVED", "1") end
    if marked > 0 then out("MARKED", tostring(marked)) end
    if slid > 0 or slideWhy then out("SLID", slideWhy or "ok", tostring(slid)) end
    -- Already on the timeline it's to go on: done. Asked to go on one that doesn't use it yet (the earlier version was
    -- only in the media pool, or used elsewhere), or moving there: placed as a new export would be, with its slide.
    local here = false
    for _, u in ipairs(uses) do if u.tl:GetUniqueId() == wantTl then here = true end end
    if wantTl == "" or here then return end
    replacedClip = found[1]
  end
end

-- Replace this clip (the timeline check): only the replacing; nothing is imported when the earlier file isn't here.
if os.getenv("MGM_ONLY_REPLACE") == "1" and not replacedClip then out("STATE", "not-in-pool") return end
local target = current
local wanted = os.getenv("MGM_FOLDER")
if wanted ~= "" and not replacedClip then
  local function find(folder)
    if folder:GetUniqueId() == wanted then return folder end
    for _, sub in ipairs(folder:GetSubFolderList()) do
      local f = find(sub)
      if f then return f end
    end
  end
  target = find(mp:GetRootFolder())
  if not target then out("STATE", "no-folder") return end
end
local items
if replacedClip then
  items = { replacedClip }
else
  mp:SetCurrentFolder(target)
  items = mp:ImportMedia({ os.getenv("MGM_FILE") })
  mp:SetCurrentFolder(current)
  if not items or #items == 0 then out("STATE", "import-failed") return end
  -- The app's clips are Teal (21 Nov 2026), in the media pool and on the timeline, so they're easy to find.
  items[1]:SetClipColor("Teal")
  if markersOn then putMoments(items[1], items[1]) end
  out("STATE", "ok")
  out("FOLDER", target:GetUniqueId(), target:GetName())
  out("PROJECT", project:GetUniqueId(), project:GetName())
end

-- On the timeline, if asked: only the timeline noted when it was asked for, at
-- MGM_AT frames from its start, on the lowest free track from V2 up (unlocked and
-- switched on), or a new one named Graphics. Resolve's playhead is put back after.
local wantedTl = os.getenv("MGM_TIMELINE") or ""
if wantedTl == "" then return end
local tl = project:GetCurrentTimeline()
if not tl or tl:GetUniqueId() ~= wantedTl then out("PLACED", "other-timeline") return end
local clip = items[1]
local tlFps = tonumber(tl:GetSetting("timelineFrameRate")) or 30
local clipFps = tonumber(clip:GetClipProperty("FPS")) or tlFps
local length = math.ceil((tonumber(clip:GetClipProperty("Frames")) or 1) * tlFps / clipFps)
local from = tl:GetStartFrame() + tonumber(os.getenv("MGM_AT"))
local to = from + length
-- With a slide, the panel goes above a free track for the copy, itself above the footage (Resolve only adds tracks at
-- the top, so the copy's track has to be found or made first).
local lowest = 2
if slideOn then
  local _, fTrack = footageUnder(tl, from, tl:GetTrackCount("video") + 1)
  if fTrack then
    local cTrack = freeTrack(tl, from, to, math.max(2, fTrack + 1), tl:GetTrackCount("video"))
    if not cTrack and tl:AddTrack("video") then
      cTrack = tl:GetTrackCount("video")
      tl:SetTrackName("video", cTrack, "Footage slide")
    end
    if cTrack then lowest = cTrack + 1 end
  end
end
local track = freeTrack(tl, from, to, lowest, tl:GetTrackCount("video"))
if not track then
  if not tl:AddTrack("video") then out("PLACED", "no-track") return end
  track = tl:GetTrackCount("video")
  tl:SetTrackName("video", track, "Graphics")
end
local playhead = tl:GetCurrentTimecode()
local placed = mp:AppendToTimeline({ { mediaPoolItem = clip, trackIndex = track, recordFrame = from, mediaType = 1 } })
if soundOn and placed and placed[1] then
  local how, at = putSound(tl, clip, placed[1])
  out("SOUND", how, tostring(at or ""))
end
if playhead then tl:SetCurrentTimecode(playhead) end
if not placed or #placed == 0 then out("PLACED", "place-failed") return end
placed[1]:SetClipColor("Teal")
if markersOn and putMoments(placed[1], clip) > 0 then out("MARKED", tostring(marked + 1)) end
out("PLACED", "ok", tostring(track), tl:GetTrackName("video", track) or "", tostring(placed[1]:GetStart() - tl:GetStartFrame()))
if slideOn then out("SLID", slideUnder(tl, placed[1], track), "1") end
`;

// The current timeline's markers from the playhead on, as frames from the
// timeline's start (the playhead too). Names lose tabs and line breaks.
const MARKERS = `${CONNECT}
local tl = project:GetCurrentTimeline()
if not tl then out("STATE", "no-timeline") return end
local fps = tonumber(tl:GetSetting("timelineFrameRate")) or 30
local function frames(tc)
  local h, m, s, f = tc:match("(%d+)[:;](%d+)[:;](%d+)[:;](%d+)")
  if not h then return nil end
  local r = math.floor(fps + 0.5)
  return ((tonumber(h) * 60 + tonumber(m)) * 60 + tonumber(s)) * r + tonumber(f)
end
local now, start = frames(tl:GetCurrentTimecode() or ""), frames(tl:GetStartTimecode() or "")
if not now or not start then out("STATE", "no-playhead") return end
out("STATE", "ok")
out("PROJECT", project:GetUniqueId(), project:GetName())
out("TIMELINE", tl:GetUniqueId(), tl:GetName())
out("FPS", tostring(fps))
out("PLAYHEAD", tostring(now - start))
for frame, m in pairs(tl:GetMarkers() or {}) do
  if frame >= now - start and tostring(m.customData or ""):sub(1, 10) ~= "mgm-draft|" then
    out("MARKER", tostring(frame), m.color or "", (tostring(m.name or ""):gsub("[\\t\\r\\n]", " ")))
  end
end
`;

// Draft markers (23 Dec 2026): where a graphic's parts are, put on the timeline to drag and read back. Which graphic and
// part each is, the time it stands for and the frame it was put on are in its hidden data, "mgm-draft|<graphic>|<part>|
// <check>|<seconds>|<frame>", so nothing is kept in the app. Resolve has one marker to a frame, and one dragged onto
// another deletes it, so they're put clear of each other and of the editor's own.
const DRAFTS = `${CONNECT}
local tl = project:GetCurrentTimeline()
if not tl then out("STATE", "no-timeline") return end
local want = os.getenv("MGM_TIMELINE") or ""
if want ~= "" and tl:GetUniqueId() ~= want then out("STATE", "other-timeline") return end
local ids = {}
for id in (os.getenv("MGM_IDS") or ""):gmatch("[^\\n]+") do ids[id] = true end
local function draftOf(m) return tostring(m.customData or ""):match("^mgm%-draft|([^|]*)|") end
local taken, removed = {}, 0
for frame, m in pairs(tl:GetMarkers() or {}) do
  local id = draftOf(m)
  if id and ids[id] and tl:DeleteMarkerAtFrame(frame) then removed = removed + 1
  else
    taken[frame] = true
    if want == "" and id then out("DRAFT", tostring(frame), tostring(m.customData), (tostring(m.name or ""):gsub("[\\t\\r\\n]", " "))) end
  end
end
local function free(f) return f >= 0 and not taken[f - 1] and not taken[f] and not taken[f + 1] end
local put, added, bad = 0, {}, {}
for line in (os.getenv("MGM_DRAFTS") or ""):gmatch("[^\\n]+") do
  local id, data, frame, name = line:match("^([^\\t]*)\\t([^\\t]*)\\t(%d+)\\t(.*)$")
  local f = tonumber(frame)
  for d = 0, 48 do
    local k = f + (d % 2 == 0 and -d / 2 or (d + 1) / 2)
    if free(k) then f = k break end
  end
  f = math.floor(f)
  if free(f) and tl:AddMarker(f, "Mint", name, "Drag it, then read it back in Motion Graphics Maker", 1, "mgm-draft|" .. data .. "|" .. f) then
    taken[f] = true
    put = put + 1
    added[#added + 1] = { id = id, f = f }
  else bad[id] = true end
end
-- All of a graphic's, or none.
for _, a in ipairs(added) do if bad[a.id] and tl:DeleteMarkerAtFrame(a.f) then put = put - 1 end end
for id in pairs(bad) do out("DRAFTBAD", id) end
out("STATE", "ok")
out("TIMELINE", tl:GetUniqueId(), tl:GetName())
out("FPS", tostring(tonumber(string.match(tostring(tl:GetSetting("timelineFrameRate") or ""), "^[%d%.]+")) or 30))
out("REMOVED", tostring(removed))
out("DONE", tostring(put))
`;

// Removes markers by frame, only on the same timeline and only if the marker
// there is still the colour it was when it was read.
const REMOVE_MARKERS = `${CONNECT}
local tl = project:GetCurrentTimeline()
if not tl or tl:GetUniqueId() ~= os.getenv("MGM_TIMELINE") then out("STATE", "other-timeline") return end
local have = tl:GetMarkers() or {}
local removed = 0
for frame, colour in os.getenv("MGM_MARKERS"):gmatch("(%d+):(%a+)") do
  local m = have[tonumber(frame)]
  if m and m.color == colour and tl:DeleteMarkerAtFrame(tonumber(frame)) then removed = removed + 1 end
end
out("STATE", "ok")
out("REMOVED", tostring(removed))
`;

// The frame under the playhead, as Resolve shows it, without the app's own clips (21 Nov 2026): those under the
// playhead (their files named as the app names them: MGM_LABELS, "SidePanel|LowerThird|…") are switched off for the
// moment of the grab and straight back on, so the backdrop is the shot a graphic goes over, b-roll and all.
const FRAME = `${CONNECT}${FRAMES}
local tl = project:GetCurrentTimeline()
if not tl then out("STATE", "no-timeline") return end
local fps = tonumber(tl:GetSetting("timelineFrameRate")) or 30
local now, start = frames(tl:GetCurrentTimecode(), fps), frames(tl:GetStartTimecode(), fps)
local labels = {}
for l in (os.getenv("MGM_LABELS") or ""):gmatch("[^|]+") do labels[l] = true end
local function ours(item)
  local mpi = item.GetMediaPoolItem and item:GetMediaPoolItem()
  local name = mpi and (mpi:GetClipProperty("File Name") or "") or ""
  local label = name:match("^(%a+)_.+_v%d+%.mov$")
  -- A footage slide's copy too, so the backdrop is the shot as it was.
  local ok, m = pcall(function() return item:GetMarkerByCustomData("mgm-slide") end)
  return (label and labels[label]) or (ok and type(m) == "table" and next(m) ~= nil)
end
local off = {}
if now and start then
  local at = tl:GetStartFrame() + now - start
  for i = 1, tl:GetTrackCount("video") do
    for k, item in pairs(tl:GetItemListInTrack("video", i) or {}) do
      if k ~= "__flags" and type(item) ~= "number" and item:GetStart() <= at and at < item:GetEnd() and ours(item) and item:GetClipEnabled() then
        if item:SetClipEnabled(false) then table.insert(off, item) end
      end
    end
  end
end
local ok, saved = pcall(function() return project:ExportCurrentFrameAsStill(os.getenv("MGM_FILE")) end)
for _, item in ipairs(off) do item:SetClipEnabled(true) end
if not ok or not saved then out("STATE", "frame-failed") return end
out("STATE", "ok")
out("HIDDEN", tostring(#off))
`;

// What's said from the playhead on (21 Nov 2026), for timing things to it: the words of every transcribed clip on the
// open timeline (not the app's own: MGM_LABELS), in the next MGM_SECONDS, as frames from the timeline's start. Resolve
// gives each word's source timecode; it's moved to where that frame of the clip sits on the timeline.
const TRANSCRIPT = `${CONNECT}${FRAMES}${SOURCE_TC}
local tl = project:GetCurrentTimeline()
if not tl then out("STATE", "no-timeline") return end
local tf = tonumber(tl:GetSetting("timelineFrameRate")) or 30
local now, start = frames(tl:GetCurrentTimecode(), tf), frames(tl:GetStartTimecode(), tf)
if not now or not start then out("STATE", "no-playhead") return end
local from = tl:GetStartFrame() + now - start
-- Resolve's In and Out on the timeline, if set (frames from its start, as the playhead), and with MGM_FROM_IN, read
-- from the In rather than the playhead (words timed to what's said, 22 Nov 2026).
local okm, marks = pcall(function() return tl:GetMarkInOut() end)
local mio = okm and type(marks) == "table" and (marks.video or marks.audio) or nil
local markIn, markOut = mio and tonumber(mio["in"]), mio and tonumber(mio["out"])
local function rel(f) if f and f >= tl:GetStartFrame() and tl:GetStartFrame() > 0 then return f - tl:GetStartFrame() end return f end
markIn, markOut = rel(markIn), rel(markOut)
if markIn then out("MARKIN", tostring(markIn)) end
if markOut then out("MARKOUT", tostring(markOut)) end
if os.getenv("MGM_FROM_IN") == "1" and markIn then from = tl:GetStartFrame() + markIn end
local to = from + math.floor((tonumber(os.getenv("MGM_SECONDS")) or 900) * tf)
-- Where reading starts; with MGM_BACK, words from that many seconds before it come too (to start earlier).
local start0 = from
from = from - math.floor((tonumber(os.getenv("MGM_BACK")) or 0) * tf)
-- The whole timeline, for lining a script up with it (22 Dec 2026).
if os.getenv("MGM_WHOLE") == "1" then from, to = tl:GetStartFrame(), tl:GetEndFrame() + 1 end
local labels = {}
for l in (os.getenv("MGM_LABELS") or ""):gmatch("[^|]+") do labels[l] = true end
out("STATE", "ok")
out("PROJECT", project:GetUniqueId(), project:GetName())
out("TIMELINE", tl:GetUniqueId(), tl:GetName())
out("FPS", tostring(tf))
out("PLAYHEAD", tostring(now - start))
-- The clips whose own sound is on the timeline, on a track that's on: the speaker, not b-roll with its sound taken off.
local heard = {}
for i = 1, tl:GetTrackCount("audio") do
  local okt, on = pcall(function() return tl:GetIsTrackEnabled("audio", i) end)
  for _, it in ipairs((not okt or on) and tl:GetItemListInTrack("audio", i) or {}) do
    local mpi = it:GetMediaPoolItem()
    if mpi and it:GetClipEnabled() and it:GetStart() < to and it:GetEnd() > from then heard[mpi:GetUniqueId()] = true end
  end
end
local clips = 0
for i = 1, tl:GetTrackCount("video") do
  for _, it in ipairs(tl:GetItemListInTrack("video", i) or {}) do
    local mpi = it:GetMediaPoolItem()
    local name = mpi and (mpi:GetClipProperty("File Name") or "") or ""
    local label = name:match("^(%a+)_.+_v%d+%.mov$")
    if mpi and it:GetClipEnabled() and not (label and labels[label]) and it:GetStart() < to and it:GetEnd() > from then
      local ok, t = pcall(function() return mpi:GetTranscription() end)
      if ok and type(t) == "table" and t.segments and #t.segments > 0 then
        clips = clips + 1
        local mf = tonumber(mpi:GetClipProperty("FPS")) or tf
        local clipStart = sourceFrames(mpi:GetClipProperty("Start TC"), mf) or 0
        for _, seg in ipairs(t.segments) do
          for _, w in ipairs(seg.words or {}) do
            local text = tostring(w.text or ""):gsub("^%s+", ""):gsub("%s+$", "")
            local src = sourceFrames(w.start, mf)
            local srcEnd = sourceFrames(w["end"], mf)
            if src and text ~= "" and not text:match("^%(") then
              local at = it:GetStart() + (src - clipStart - it:GetSourceStartFrame()) * tf / mf
              local ends = srcEnd and it:GetStart() + (srcEnd - clipStart - it:GetSourceStartFrame()) * tf / mf or at
              if at >= from and at >= it:GetStart() and at < it:GetEnd() and at < to then
                out("WORD", tostring(math.floor(at - tl:GetStartFrame() + 0.5)), (text:gsub("[\\t\\r\\n]", " ")), tostring(math.floor(math.min(ends, it:GetEnd()) - tl:GetStartFrame() + 0.5)))
              end
            end
          end
        end
      else
        -- Not transcribed, with sound: it can be. Whether it's where reading starts, and whether its sound is heard.
        local near = it:GetStart() <= start0 + 30 * tf and it:GetEnd() > start0
        local id = mpi:GetUniqueId()
        local ch = tonumber(mpi:GetClipProperty("Audio Ch") or "") or 0
        if ch > 0 and (near or heard[id]) then
          out("UNTRANSCRIBED", id, (name:gsub("[\\t\\r\\n]", " ")), near and "1" or "0", heard[id] and "1" or "0")
        end
      end
    end
  end
end
out("CLIPS", tostring(clips))
`;

// Transcribes clips in Resolve (22 Nov 2026): the media pool clips with these ids (MGM_IDS), as Clip › Audio
// Transcription › Transcribe does. Resolve does it there and then; a long clip takes a while.
const TRANSCRIBE = `${CONNECT}
local want = {}
for id in (os.getenv("MGM_IDS") or ""):gmatch("[^|]+") do want[id] = true end
local done = 0
local function walk(folder)
  for _, c in ipairs(folder:GetClipList() or {}) do
    if want[c:GetUniqueId()] then
      local ok, r = pcall(function() return c:TranscribeAudio() end)
      if ok and r then done = done + 1 end
    end
  end
  for _, f in ipairs(folder:GetSubFolderList() or {}) do walk(f) end
end
walk(mp:GetRootFolder())
out("STATE", "ok")
out("TRANSCRIBED", tostring(done))
`;

/** Transcribes these media pool clips in Resolve; resolves once Resolve has finished (up to 15 minutes). */
export const resolveTranscribe = async (ids) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const r = await fuscript(TRANSCRIBE, { MGM_IDS: ids.join("|") }, 15 * 60_000);
    const state = r.STATE?.[0] ?? "error";
    return { ...shape(state, r), transcribed: Number(r.TRANSCRIBED?.[0]) || 0 };
  } catch (e) {
    return failed(e);
  }
};

// The files of these media pool clips (MGM_IDS), and whether each has a transcript already.
const CLIP_FILES = `${CONNECT}
local want = {}
for id in (os.getenv("MGM_IDS") or ""):gmatch("[^|]+") do want[id] = true end
local function walk(folder)
  for _, c in ipairs(folder:GetClipList() or {}) do
    local id = c:GetUniqueId()
    if want[id] then
      want[id] = nil
      local ok, t = pcall(function() return c:GetTranscription() end)
      local has = ok and type(t) == "table" and t.segments and #t.segments > 0
      out("CLIPFILE", id, ((c:GetClipProperty("File Name") or ""):gsub("[\\t\\r\\n]", " ")), has and "1" or "0", c:GetClipProperty("File Path") or "")
    end
  end
  for _, f in ipairs(folder:GetSubFolderList() or {}) do walk(f) end
end
walk(mp:GetRootFolder())
out("STATE", "ok")
`;

// Gives a clip (MGM_ID) the transcript in a file (MGM_FILE: "S" starts a segment, "W" start, end and word, in seconds
// into the clip), as source timecodes. A clip that has one keeps it: someone may have corrected it.
const SET_TRANSCRIPT = `${CONNECT}${SOURCE_TC}
local function find(folder)
  for _, c in ipairs(folder:GetClipList() or {}) do if c:GetUniqueId() == os.getenv("MGM_ID") then return c end end
  for _, f in ipairs(folder:GetSubFolderList() or {}) do
    local c = find(f)
    if c then return c end
  end
end
out("STATE", "ok")
local clip = find(mp:GetRootFolder())
if not clip then out("DONE", "gone") return end
local ok, have = pcall(function() return clip:GetTranscription() end)
if not ok then out("DONE", "cannot") return end
if type(have) == "table" and have.segments and #have.segments > 0 then out("DONE", "kept") return end
local fps = tonumber(clip:GetClipProperty("FPS")) or 30
local startTc = clip:GetClipProperty("Start TC")
local from, drop = sourceFrames(startTc, fps) or 0, tostring(startTc):find(";") ~= nil
local function tc(seconds) return sourceTc(from + math.floor(tonumber(seconds) * fps + 0.5), fps, drop) end
local segments = {}
for line in io.lines(os.getenv("MGM_FILE")) do
  if line == "S" then table.insert(segments, { words = {} })
  else
    local a, b, text = line:match("^W\\t([%d.]+)\\t([%d.]+)\\t(.+)$")
    if a then table.insert(segments[#segments].words, { text = text, start = tc(a), ["end"] = tc(b) }) end
  end
end
for _, s in ipairs(segments) do s.start, s["end"] = s.words[1].start, s.words[#s.words]["end"] end
local did, r = pcall(function() return clip:SetTranscription({ segments = segments }) end)
out("DONE", did and r and "ok" or did and "refused" or "cannot")
`;

/** These media pool clips' files: { id, name, transcribed, file }, in the order asked for. */
export const resolveClipFiles = async (ids) => {
  const r = await fuscript(CLIP_FILES, { MGM_IDS: ids.join("|") }, 60_000);
  if (r.STATE?.[0] !== "ok") throw new Error(REASONS[r.STATE?.[0]] ?? REASONS.error);
  const found = new Map((r.CLIPFILE ?? []).map(([id, name, has, file]) => [id, { id, name, transcribed: has === "1", file: file ?? "" }]));
  return ids.map((id) => found.get(id)).filter(Boolean);
};

const NOT_SET = {
  gone: "Its project isn't open in Resolve any more.",
  cannot: "This version of Resolve can't be given a transcript.",
  refused: "Resolve didn't take the transcript.",
};
/** The transcript as SET_TRANSCRIPT reads it. */
export const transcriptLines = (stretches) =>
  stretches.map((s) => ["S", ...s.map((w) => `W\t${w.start.toFixed(3)}\t${w.end.toFixed(3)}\t${w.text.replace(/\s+/g, " ")}`)].join("\n")).join("\n") + "\n";
/** Gives a media pool clip its transcript, unless it has one: "ok" or "kept". */
export const resolveSetTranscript = async (id, stretches) => {
  const file = path.join(os.tmpdir(), `mgm-words-${crypto.randomUUID()}.txt`);
  try {
    await fsp.writeFile(file, transcriptLines(stretches), { mode: 0o600 });
    const r = await fuscript(SET_TRANSCRIPT, { MGM_ID: id, MGM_FILE: file }, 60_000);
    const did = r.DONE?.[0];
    if (did !== "ok" && did !== "kept") throw new Error(NOT_SET[did] ?? REASONS[r.STATE?.[0]] ?? REASONS.error);
    return did;
  } finally {
    await fsp.rm(file, { force: true });
  }
};

const REASONS = {
  "not-installed": "DaVinci Resolve isn't installed on this Mac.",
  "not-running": "Resolve isn't open.",
  "no-scripting": "Resolve didn't answer. In Resolve, set Preferences › System › General › External scripting using to Local (Studio only).",
  "no-project": "No project is open in Resolve.",
  "other-project": "A different project is open in Resolve now.",
  "no-folder": "The media pool folder has gone.",
  "no-timeline": "No timeline is open in Resolve.",
  "no-playhead": "Resolve didn't say where its playhead is.",
  "other-timeline": "A different timeline is open in Resolve now.",
  "not-in-pool": "That clip isn't in the open project's media pool any more.",
  "clip-gone": "That clip isn't where it was on the timeline any more. Read the timeline again.",
  "import-failed": "Resolve couldn't import the file.",
  "place-failed": "Resolve couldn't put it on the timeline.",
  "replace-failed": "Resolve couldn't replace the earlier version with it.",
  "frame-failed": "Resolve couldn't save the frame. Click in its timeline and try again.",
  "slide-no-footage": "There's no footage under it to slide.",
  "slide-footage-changes": "The footage under it changes before the panel ends, so it wasn't slid.",
  "slide-no-track": "There's no free track between the footage and the panel, so it wasn't slid.",
  "slide-copy-failed": "Resolve couldn't copy the footage to slide it.",
  "slide-wrong-page": "Switch Resolve to the Edit page so it can add the slide's Fusion composition.",
  "slide-comp-failed": "Resolve couldn't add the slide's Fusion composition (check that the clip under it isn't a compound/multicam clip).",
  "slide-save-failed": "Resolve couldn't save the temporary Fusion composition for the footage slide.",
  "slide-import-failed": "Resolve couldn't import the slide's Fusion composition onto the copied clip.",
  "sound-no-track": "Resolve couldn't add an audio track for the sound: drag it on from the media pool.",
  "sound-failed": "Resolve couldn't put the sound on the timeline: drag it on from the media pool.",
  "no-track": "Resolve couldn't add a track for it.",
  "no-answer": "Resolve didn't answer. Press play in Resolve for a moment (after it's opened it can stay quiet until the timeline is used), then try again.",
  error: "Resolve didn't answer.",
};

// A script that ran out of time (Resolve not answering) or failed some other way.
const failed = (e) => shape(e?.killed ? "no-answer" : "error");

const fuscript = async (script, env = {}, timeout = 20_000) => {
  const { stdout } = await run(FUSCRIPT, ["-l", "lua", "-x", script], { env: { ...process.env, ...env }, timeout });
  const r = { MARKER: [], WORD: [], DRAFT: [], DRAFTBAD: [] };
  for (const line of stdout.split("\n")) {
    const [key, ...rest] = line.split("\t");
    if (key === "MARKER" || key === "DRAFT" || key === "DRAFTBAD") r[key].push(rest);
    else if (key === "WORD") r.WORD.push(rest);
    else if (key === "UNTRANSCRIBED") (r.UNTRANSCRIBED ??= []).push(rest);
    else if (key === "CLIP") (r.CLIP ??= []).push(rest);
    else if (key === "CLIPFILE") (r.CLIPFILE ??= []).push(rest);
    else if (["STATE", "PROJECT", "FOLDER", "TIMELINE", "FPS", "START", "PLAYHEAD", "REMOVED", "PLACED", "REPLACED", "HIDDEN", "SLID", "SLIDE_ERR", "CLIPS", "MARKIN", "MARKOUT", "TRANSCRIBED", "SIZE", "MARKED", "DONE"].includes(key)) r[key] = rest;
  }
  return r;
};

const running = async () => {
  if (process.env.MGM_FUSCRIPT) return true; // a stand-in for tests: no Resolve needed
  try {
    await run("pgrep", ["-f", "DaVinci Resolve.app/Contents/MacOS/Resolve"]);
    return true;
  } catch {
    return false; // pgrep exits 1 when nothing matches
  }
};

/** The result in one shape: ok, reason, the project and folder, and the open timeline. */
const shape = (state, r = {}) => ({
  ok: state === "ok",
  state,
  reason: state === "ok" ? "" : REASONS[state] ?? REASONS.error,
  project: r.PROJECT ? { id: r.PROJECT[0], name: r.PROJECT[1] } : null,
  folder: r.FOLDER ? { id: r.FOLDER[0], name: r.FOLDER[1] } : null,
  ...(r.TIMELINE && r.START
    ? {
        timeline: {
          id: r.TIMELINE[0],
          name: r.TIMELINE[1],
          fps: Number(r.FPS?.[0]) || 30,
          start: r.START[0],
          playhead: r.PLAYHEAD ? Number(r.PLAYHEAD[0]) : null,
          // Its size (6 Dec 2026), which the Export bar follows with Add to Resolve ticked.
          ...(Number(r.SIZE?.[0]) > 0 && Number(r.SIZE?.[1]) > 0 ? { width: Number(r.SIZE[0]), height: Number(r.SIZE[1]) } : {}),
        },
      }
    : {}),
});

// The timeline check (24 Nov 2026): the app's clips on the open timeline (files named as it names them: MGM_LABELS),
// one CLIP line each (track, start and end as frames from the timeline's start, file, its frame rate and size, whether
// it's switched on, whether a footage slide is under it, the track's name, whether it has the app's markers, how much of its start is trimmed), and the timeline's own frame rate and size.
// Reads only.
const TIMELINE = `${CONNECT}${FRAMES}${MOMENTS_LUA}
local tl = project:GetCurrentTimeline()
if not tl then out("STATE", "no-timeline") return end
local labels = {}
for l in (os.getenv("MGM_LABELS") or ""):gmatch("[^|]+") do labels[l] = true end
local function isSlideCopy(item)
  local ok, m = pcall(function() return item:GetMarkerByCustomData("mgm-slide") end)
  return ok and type(m) == "table" and next(m) ~= nil
end
local fps = tonumber(tl:GetSetting("timelineFrameRate")) or 30
local now, start = frames(tl:GetCurrentTimecode(), fps), frames(tl:GetStartTimecode(), fps)
out("STATE", "ok")
out("PROJECT", project:GetUniqueId(), project:GetName())
out("TIMELINE", tl:GetUniqueId(), tl:GetName())
out("FPS", tostring(fps))
out("START", tl:GetStartTimecode() or "")
out("SIZE", tostring(tl:GetSetting("timelineResolutionWidth") or ""), tostring(tl:GetSetting("timelineResolutionHeight") or ""))
if now and start then out("PLAYHEAD", tostring(now - start)) end
local first = tl:GetStartFrame()
local tracks = tl:GetTrackCount("video")
for i = 1, tracks do
  local okt, on = pcall(function() return tl:GetIsTrackEnabled("video", i) end)
  local shown = not okt or on ~= false
  for _, it in ipairs(tl:GetItemListInTrack("video", i) or {}) do
    local mpi = it:GetMediaPoolItem()
    local name = mpi and (mpi:GetClipProperty("File Name") or "") or ""
    local label = name:match("^(%a+)_.+_v%d+%.mov$") or name:match("^(%a+)_.+_v%d+%.mp4$")
    if label and labels[label] and not isSlideCopy(it) then
      local slid = "0"
      for j = 1, i - 1 do
        for _, o in ipairs(tl:GetItemListInTrack("video", j) or {}) do
          if o:GetStart() == it:GetStart() and isSlideCopy(o) then slid = "1" end
        end
      end
      out("CLIP", tostring(i), tostring(it:GetStart() - first), tostring(it:GetEnd() - first), mpi:GetClipProperty("File Path") or "",
        tostring(mpi:GetClipProperty("FPS") or ""), tostring(mpi:GetClipProperty("Resolution") or ""), (shown and it:GetClipEnabled()) and "1" or "0", slid,
        tl:GetTrackName("video", i) or "", hasMoments(it) and "1" or "0", tostring(it:GetLeftOffset() or 0))
    end
  end
end
`;

/** The app's clips on the open timeline, for the timeline check: → { ok, reason, timeline, clips: [{ track, trackName,
 * start, end, file, fps, width, height, enabled, slid, offset }] }, with the timeline's size. `offset`: how much of its start is trimmed, in the timeline's frames. */
export const resolveTimeline = async (labels) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const r = await fuscript(TIMELINE, { MGM_LABELS: labels.join("|") });
    const out = shape(r.STATE?.[0] ?? "error", r);
    if (!out.ok) return out;
    const [w, h] = (r.SIZE ?? []).map(Number);
    return {
      ...out,
      timeline: { ...out.timeline, width: w || null, height: h || null },
      clips: (r.CLIP ?? []).map(([track, start, end, file, fps, res, enabled, slid, trackName, marked, offset]) => {
        const [cw, ch] = String(res).split("x").map(Number);
        return { track: Number(track), trackName, start: Number(start), end: Number(end), file, fps: Number(fps) || null, width: cw || null, height: ch || null, enabled: enabled === "1", slid: slid === "1", marked: marked === "1", offset: Number(offset) || 0 };
      }),
    };
  } catch (e) {
    return failed(e);
  }
};

// The timeline check's Add markers and Remove markers (25 Nov 2026): the app's clip on the open timeline (MGM_TIMELINE)
// on track MGM_TRACK starting MGM_START frames from its start, and its media pool clip. MGM_MOMENTS empty: removes.
const CLIP_MOMENTS = `${CONNECT}${MOMENTS_LUA}
local tl = project:GetCurrentTimeline()
if not tl or tl:GetUniqueId() ~= os.getenv("MGM_TIMELINE") then out("STATE", "other-timeline") return end
local at = tl:GetStartFrame() + tonumber(os.getenv("MGM_START"))
local it
for _, x in ipairs(tl:GetItemListInTrack("video", tonumber(os.getenv("MGM_TRACK"))) or {}) do
  if x:GetStart() == at then it = x end
end
local mpi = it and it:GetMediaPoolItem()
if not mpi then out("STATE", "clip-gone") return end
out("STATE", "ok")
if #moments > 0 then
  out("DONE", tostring(putMoments(it, mpi)))
  putMoments(mpi, mpi)
else
  out("DONE", tostring(clearMoments(it)))
  clearMoments(mpi)
end
`;

/** A graphic's moments ([{ at, label }], seconds from its start) as MOMENTS_LUA reads them: one a line, in time
 * order, names without tabs or line breaks; ones without a time are left out. */
export const momentLines = (moments) =>
  (Array.isArray(moments) ? moments : [])
    .filter((m) => Number.isFinite(m?.at) && m.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((m) => `${Math.round(m.at * 1000) / 1000}\t${String(m.label ?? "").replace(/[\t\r\n]+/g, " ").trim().slice(0, 80) || "Moment"}`)
    .join("\n");

/** Adds a graphic's moments as markers on one of its clips on the open timeline (and its media pool clip), or with no
 * `moments` removes the app's markers from them. → { ok, reason, done: how many markers went on or came off }. */
export const resolveClipMoments = async ({ timeline, track, start }, moments = []) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const r = await fuscript(CLIP_MOMENTS, { MGM_TIMELINE: timeline, MGM_TRACK: String(track), MGM_START: String(start), MGM_MOMENTS: momentLines(moments) });
    return { ...shape(r.STATE?.[0] ?? "error", r), done: Number(r.DONE?.[0]) || 0 };
  } catch (e) {
    return failed(e);
  }
};

// Moves the open timeline's playhead to a timecode (MGM_TC), if it's still the timeline asked about.
const GO_TO = `${CONNECT}
local tl = project:GetCurrentTimeline()
if not tl or tl:GetUniqueId() ~= os.getenv("MGM_TIMELINE") then out("STATE", "other-timeline") return end
out("STATE", tl:SetCurrentTimecode(os.getenv("MGM_TC")) and "ok" or "error")
`;

/** Puts Resolve's playhead `frame` frames from the start of `timeline` (its id), when that's the open one: where a
 * graphic timed from what's said or markers now starts (23 Nov 2026). → { ok, reason }. */
export const resolveGoTo = async (timeline, frame) => {
  const now = await resolveStatus();
  if (!now.ok) return now;
  if (now.timeline?.id !== timeline) return shape("other-timeline");
  try {
    const r = await fuscript(GO_TO, { MGM_TIMELINE: timeline, MGM_TC: timecodeAfter(now.timeline.start, Math.max(0, Math.round(frame)), now.timeline.fps) });
    return shape(r.STATE?.[0] ?? "error");
  } catch (e) {
    return failed(e);
  }
};

/** Replace this clip (the timeline check): `file`'s clip in the open project's media pool takes `newer` instead, wherever
 * it's used, fitted as Replace earlier versions fits clips, its footage slides remade (`slide`). Nothing is imported or
 * placed. → { ok, reason, replaced: { count, uses, cut, was } }. */
const realTmpDir = () => {
  try {
    return fs.realpathSync(os.tmpdir());
  } catch {
    return os.tmpdir();
  }
};

export const resolveReplaceClip = async (file, newer, slide = null, moments = []) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  const comp = path.join(realTmpDir(), `mgm-slide-${process.pid}-${Date.now()}.comp`);
  try {
    const r = await fuscript(ADD, {
      MGM_FILE: newer,
      MGM_PROJECT: "",
      MGM_FOLDER: "",
      MGM_TIMELINE: "",
      MGM_AT: "0",
      MGM_MOVE: "",
      MGM_ONLY_REPLACE: "1",
      MGM_EARLIER: file,
      MGM_SLIDE: slide ? slide.keys.map(([sec, x]) => `${sec}:${x}`).join(",") : "",
      MGM_SLIDE_ON: "",
      MGM_COMP: comp,
      MGM_LABELS: (slide?.labels ?? []).join("|"),
      MGM_MOMENTS: momentLines(moments),
      MGM_MARKERS_ON: "",
    });
    const out = shape(r.STATE?.[0] ?? "error", r);
    if (!out.ok) return out;
    const [count, uses, cut, was] = r.REPLACED ?? [];
    return { ...out, replaced: { count: Number(count) || 0, uses: Number(uses) || 0, cut: Number(cut) || 0, was } };
  } catch (e) {
    return failed(e);
  } finally {
    await fsp.rm(comp, { force: true }).catch(() => {});
  }
};

/** Whether files can be added now, and to which project and folder. */
export const resolveStatus = async () => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const r = await fuscript(STATUS);
    return shape(r.STATE?.[0] ?? "error", r);
  } catch (e) {
    return failed(e);
  }
};

/**
 * Imports `file` into a folder of the open project: `target` ({ project, folder }
 * ids, from a status taken when the export was queued), or the selected folder.
 * With `place` ({ timeline: id, at: frames from its start }) it also goes on that
 * timeline, if it's still the open one: `placed` says where ({ track, trackName, at })
 * or `placeReason` why not. The file is in the media pool either way.
 * With `earlier` (paths of earlier versions, from earlierVersions), any of them in the
 * project's media pool are replaced by it instead, and nothing is imported or placed:
 * `replaced` says what ({ count, uses, cut, was }).
 */
export const addToResolve = async (file, target, place, earlier = [], slide = null, markers = null, sound = false) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  const comp = path.join(realTmpDir(), `mgm-slide-${process.pid}-${Date.now()}.comp`);
  try {
    const r = await fuscript(ADD, {
      MGM_FILE: file,
      MGM_SOUND: sound ? "1" : "",
      MGM_PROJECT: target?.project ?? "",
      MGM_FOLDER: target?.folder ?? "",
      MGM_TIMELINE: place?.timeline ?? "",
      MGM_AT: String(Math.max(0, Math.round(place?.at ?? 0))),
      MGM_MOVE: place?.from === "markers" ? "1" : "",
      MGM_EARLIER: earlier.join("\n"),
      MGM_SLIDE: slide ? slide.keys.map(([sec, x]) => `${sec}:${x}`).join(",") : "",
      MGM_SLIDE_ON: slide?.on ? "1" : "",
      MGM_COMP: comp,
      MGM_LABELS: (slide?.labels ?? []).join("|"),
      MGM_MOMENTS: momentLines(markers?.moments),
      MGM_MARKERS_ON: markers?.on && markers.moments?.length ? "1" : "",
    });
    const out = shape(r.STATE?.[0] ?? "error", r);
    const withMarks = (x) => (r.MARKED ? { ...x, marked: Number(r.MARKED[0]) || 0 } : x);
    // The footage slide, if one was made or remade: how many, or why not.
    const slideDetail = r.SLIDE_ERR?.[0];
    if (slideDetail) console.error(`Resolve footage slide detail: ${slideDetail}`);
    const baseReason = r.SLID ? (REASONS[r.SLID[0]] ?? REASONS.error) : "";
    const slid = r.SLID ? (r.SLID[0] === "ok" ? { slid: Number(r.SLID[1]) || 1 } : { slideReason: slideDetail ? `${baseReason} [${slideDetail}]` : baseReason }) : {};
    // Replaced, and placed too if the timeline it was to go on didn't use it yet.
    const replaced = out.ok && r.REPLACED ? (([count, uses, cut, was]) => ({ replaced: { count: Number(count), uses: Number(uses), cut: Number(cut), was } }))(r.REPLACED) : {};
    if (!out.ok || !place || (r.REPLACED && !r.PLACED)) return withMarks({ ...out, ...replaced, ...slid });
    const [state, track, trackName, at] = r.PLACED ?? ["error"];
    return withMarks(
      state === "ok"
        ? { ...out, ...replaced, placed: { track: Number(track), trackName, at: Number(at) }, ...slid, ...(r.SOUND && r.SOUND[0] !== "ok" ? { soundReason: REASONS[r.SOUND[0]] ?? REASONS.error } : r.SOUND ? { soundTrack: Number(r.SOUND[1]) } : {}) }
        : { ...out, ...replaced, placeReason: REASONS[state] ?? REASONS.error },
    );
  } catch (e) {
    return failed(e);
  } finally {
    await fsp.rm(comp, { force: true }).catch(() => {});
  }
};

/**
 * The open timeline's markers from the playhead on: `markers` as { at (seconds
 * from the playhead), frame (from the timeline's start), colour, name }, in order.
 */
export const resolveMarkers = async () => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const r = await fuscript(MARKERS);
    const state = r.STATE?.[0] ?? "error";
    if (state !== "ok") return shape(state, r);
    const fps = Number(r.FPS?.[0]) || 30;
    const playhead = Number(r.PLAYHEAD?.[0]) || 0;
    const markers = r.MARKER.map(([frame, colour, name]) => ({ frame: Number(frame), colour, name: name ?? "" }))
      .filter((m) => Number.isFinite(m.frame))
      .sort((a, b) => a.frame - b.frame)
      .map((m) => ({ ...m, at: (m.frame - playhead) / fps }));
    return { ...shape(state, r), timeline: r.TIMELINE ? { id: r.TIMELINE[0], name: r.TIMELINE[1] } : null, fps, playhead, markers };
  } catch (e) {
    return failed(e);
  }
};

const drafts = async (env) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const r = await fuscript(DRAFTS, env);
    const out = shape(r.STATE?.[0] ?? "error", r);
    if (!out.ok) return out;
    return { ...out, timeline: { id: r.TIMELINE[0], name: r.TIMELINE[1] }, fps: Number(r.FPS?.[0]) || 30, removed: Number(r.REMOVED?.[0]) || 0, put: Number(r.DONE?.[0]) || 0, r };
  } catch (e) {
    return failed(e);
  }
};
/** The open timeline's draft markers: { id, part, check, at (the seconds it stands for), put (the frame it was put on),
 * frame (where it is now), name }. */
export const resolveDrafts = async () => {
  const { r, ...out } = await drafts({ MGM_TIMELINE: "", MGM_IDS: "", MGM_DRAFTS: "" });
  if (!out.ok) return out;
  const list = r.DRAFT.flatMap(([frame, data, name]) => {
    const [, id, part, check, at, put] = String(data).split("|");
    return part && Number.isFinite(Number(at)) && Number.isFinite(Number(put)) ? [{ id: decodeURIComponent(id), part, check, at: Number(at), put: Number(put), frame: Number(frame), name: name ?? "" }] : [];
  });
  return { ...out, drafts: list.sort((a, b) => a.frame - b.frame) };
};
/** Puts graphics' draft markers on `timeline` (its id), if it's open, in place of any they had there. `graphics`:
 * { id, check, marks: { part, at (seconds), name }[] }[]. → { put, failed: the ids Resolve wouldn't take }. */
export const putResolveDrafts = async (timeline, fps, graphics) => {
  const clean = (t) => String(t).replace(/[\t\r\n]+/g, " ").trim().slice(0, 80);
  const lines = graphics.flatMap((g) => {
    const id = encodeURIComponent(g.id);
    return g.marks.map((m) => [id, [id, m.part, g.check, m.at.toFixed(3)].join("|"), Math.max(0, Math.round(m.at * fps)), clean(m.name)].join("\t"));
  });
  const { r, ...out } = await drafts({ MGM_TIMELINE: timeline, MGM_IDS: graphics.map((g) => encodeURIComponent(g.id)).join("\n"), MGM_DRAFTS: lines.join("\n") });
  return out.ok ? { ...out, failed: r.DRAFTBAD.map(([id]) => decodeURIComponent(id)) } : out;
};
/** Takes these graphics' draft markers off `timeline`, if it's open. Nobody else's are touched. */
export const removeResolveDrafts = async (timeline, ids) => {
  const { r: _r, ...out } = await drafts({ MGM_TIMELINE: timeline, MGM_IDS: ids.map((i) => encodeURIComponent(i)).join("\n"), MGM_DRAFTS: "" });
  return out;
};

/** Removes `markers` ({ frame, colour }) from the timeline `timeline` (its id), if it's still open. */
export const removeResolveMarkers = async (timeline, markers) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const list = markers.map((m) => `${m.frame}:${m.colour}`).join(",");
    const r = await fuscript(REMOVE_MARKERS, { MGM_TIMELINE: timeline, MGM_MARKERS: list });
    return { ...shape(r.STATE?.[0] ?? "error", r), removed: Number(r.REMOVED?.[0]) || 0 };
  } catch (e) {
    return failed(e);
  }
};

/**
 * Where on Resolve's open timeline an export goes (`status` from resolveStatus): where its
 * markers said it starts, if it was timed from markers on that timeline (`resolveAt`,
 * frames from the timeline's start), or else the playhead.
 */
export const placeOn = (props, status) => {
  const tl = status.timeline;
  if (!tl) throw new Error(`Can't put it on the timeline: no timeline is open in Resolve. Untick "On the timeline" to export anyway.`);
  const marked = props?.resolveAt?.timeline === tl.id && Number.isFinite(props.resolveAt.frame);
  if (!marked && tl.playhead == null) throw new Error("Can't put it on the timeline: Resolve didn't say where its playhead is.");
  return { timeline: tl.id, timelineName: tl.name, fps: tl.fps, start: tl.start, at: marked ? props.resolveAt.frame : tl.playhead, from: marked ? "markers" : "playhead" };
};

// The footage slide's note: how many were made, or why not.
const slideNote = (r) => (r.slid ? { slid: r.slid } : r.slideReason ? { slideReason: r.slideReason } : {});

// A track as the editor sees it: V3, or V4 (Graphics) when it has a name of its own.
export const trackLabel = ({ track, trackName }) => (!trackName || trackName === `Video ${track}` ? `V${track}` : `V${track} (${trackName})`);

// What the exports list says about the timeline, after adding to Resolve.
export const placedNote = (r, place) => ({ ...placeNote(r, place), ...(r.marked ? { marked: r.marked } : {}), ...(r.soundReason ? { soundReason: r.soundReason } : {}) });
const placeNote = (r, place) =>
  r.replaced && !r.placed && !r.placeReason
    ? { replaced: r.replaced, ...slideNote(r) }
    : r.replaced
      ? { replaced: r.replaced, ...placeNote({ ...r, replaced: undefined }, place) }
      : !place
    ? {}
    : r.placed
      ? { placed: { timeline: place.timelineName, track: trackLabel(r.placed), at: timecodeAfter(place.start, r.placed.at, place.fps) }, ...slideNote(r) }
      : { placeReason: r.placeReason };

/**
 * Saves the frame under Resolve's playhead to `file` (a .jpg), without the app's own clips (`labels`: the file labels
 * it names exports with). → { ok, reason, hidden: how many of its clips were switched off for it }.
 */
export const resolveFrame = async (file, labels) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const r = await fuscript(FRAME, { MGM_FILE: file, MGM_LABELS: labels.join("|") });
    return { ...shape(r.STATE?.[0] ?? "error", r), hidden: Number(r.HIDDEN?.[0]) || 0 };
  } catch (e) {
    return failed(e);
  }
};

export const eachOnce = (rows) => {
  const by = new Map();
  for (const [id, name, near, heard] of rows) {
    const c = by.get(id) ?? { id, name: name ?? "", near: false, heard: false };
    by.set(id, { ...c, near: c.near || near === "1", heard: c.heard || heard === "1" });
  }
  return [...by.values()];
};

/**
 * What's said on the open timeline from the playhead on (`labels`: the app's file labels, so its own clips are left
 * out): `words` as { at (seconds from the playhead), text }, in order, and how many transcribed clips they came from.
 */
export const resolveTranscript = async (labels, seconds = 900, { fromIn = false, back = 0, whole = false } = {}) => {
  if (!fs.existsSync(FUSCRIPT)) return shape("not-installed");
  if (!(await running())) return shape("not-running");
  try {
    const r = await fuscript(TRANSCRIPT, { MGM_LABELS: labels.join("|"), MGM_SECONDS: String(seconds), MGM_FROM_IN: fromIn ? "1" : "", MGM_BACK: String(back), MGM_WHOLE: whole ? "1" : "" });
    const state = r.STATE?.[0] ?? "error";
    if (state !== "ok") return shape(state, r);
    const fps = Number(r.FPS?.[0]) || 30;
    const playhead = Number(r.PLAYHEAD?.[0]) || 0;
    const markIn = r.MARKIN ? Number(r.MARKIN[0]) : null;
    const markOut = r.MARKOUT ? Number(r.MARKOUT[0]) : null;
    // Times are seconds from where it reads from: the playhead, or the In with fromIn (when there is one).
    const origin = fromIn && markIn !== null ? markIn : playhead;
    const secs = (f) => Math.round(((f - origin) / fps) * 1000) / 1000;
    const words = r.WORD.map(([frame, text, end]) => ({ frame: Number(frame), text: text ?? "", end: Number(end) }))
      .filter((w) => Number.isFinite(w.frame))
      .sort((a, b) => a.frame - b.frame)
      .map((w) => ({ at: secs(w.frame), text: w.text, ...(Number.isFinite(w.end) && w.end > w.frame ? { end: secs(w.end) } : {}) }));
    return {
      ...shape(state, r),
      timeline: r.TIMELINE ? { id: r.TIMELINE[0], name: r.TIMELINE[1] } : null,
      fps,
      playhead,
      origin,
      marks: markIn !== null || markOut !== null ? { in: markIn, out: markOut } : null,
      clips: Number(r.CLIPS?.[0]) || 0,
      // Clips with sound that aren't transcribed yet, once each however many pieces they're cut into: `near` is where
      // reading starts, `heard` has its sound on the timeline.
      untranscribed: eachOnce(r.UNTRANSCRIBED ?? []),
      words,
    };
  } catch (e) {
    return failed(e);
  }
};

