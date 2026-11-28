-- Edit in Motion Graphics Maker (Workspace › Scripts in Resolve, 21 Nov 2026): opens the graphic a clip was made
-- from, in the app. Written by the app's installer, which fills in where the app and its data folder are (each update
-- replaces it); the app's source is graphics/lib/resolve-edit.lua.
--
-- It notes the clips' files, the selected ones first, then those under the playhead from the top track down, then any
-- selected in the media pool, in a request file in the app's data folder, and opens the app. The app reads the request
-- when its window comes to the front, opens the first file it made, or says why it can't. It runs nothing else and
-- changes nothing in Resolve.

local APP = [[__APP__]]
local REQUEST = [[__REQUEST__]]

local paths, seen = {}, {}
local function add(mpi)
  local f = mpi and mpi:GetClipProperty("File Path")
  if f and f ~= "" and not seen[f] then
    seen[f] = true
    table.insert(paths, f)
  end
end
local function addItem(item)
  if type(item) ~= "number" and type(item) ~= "string" and item.GetMediaPoolItem then add(item:GetMediaPoolItem()) end
end
-- Resolve's lists come back as tables with a `__flags` number among the clips: only the clips.
local function clips(t)
  local out = {}
  for k, v in pairs(t or {}) do
    if k ~= "__flags" and type(v) ~= "number" and type(v) ~= "string" then table.insert(out, v) end
  end
  return out
end

local resolve = Resolve()
local project = resolve and resolve:GetProjectManager():GetCurrentProject()
local tl = project and project:GetCurrentTimeline()
if tl then
  for _, item in ipairs(clips(tl:GetSelectedClips())) do addItem(item) end
  -- Under the playhead, from the top track down (graphics sit above the footage).
  local fps = tonumber(tl:GetSetting("timelineFrameRate")) or 30
  local function frames(tc)
    local h, m, s, f = tostring(tc or ""):match("(%d+)[:;](%d+)[:;](%d+)[:;](%d+)")
    if not h then return nil end
    local r = math.floor(fps + 0.5)
    return ((tonumber(h) * 60 + tonumber(m)) * 60 + tonumber(s)) * r + tonumber(f)
  end
  local now, start = frames(tl:GetCurrentTimecode()), frames(tl:GetStartTimecode())
  if now and start then
    local at = tl:GetStartFrame() + now - start
    for i = tl:GetTrackCount("video"), 1, -1 do
      for _, item in ipairs(clips(tl:GetItemListInTrack("video", i))) do
        if item:GetStart() <= at and at < item:GetEnd() then addItem(item) end
      end
    end
  end
end
if project then
  for _, mpi in ipairs(clips(project:GetMediaPool():GetSelectedClips())) do add(mpi) end
end

local out = io.open(REQUEST, "w")
if not out then
  print("Motion Graphics Maker: couldn't write " .. REQUEST)
  return
end
out:write("mgm-edit-request\n")
for _, f in ipairs(paths) do out:write(f, "\n") end
out:close()

-- LuaJIT gives back the exit status (0 is success); newer Luas give true.
local status = os.execute('open "' .. APP .. '"')
if status ~= 0 and status ~= true then
  print("Motion Graphics Maker isn't installed at " .. APP .. ". Run the installer to set it up.")
end
