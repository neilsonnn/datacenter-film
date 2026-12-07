# datacenter-film

Films from the infiniband

<img width="640" height="360" alt="datacenter-film-1" src="https://github.com/user-attachments/assets/629168b2-7586-4c4e-8354-3613f70fddfb" />


## Setup

Set `FAL_KEY` in `app/.env` using `app/.env.example` as a reference.

```
cd app
bun install
bun run dev
```

## Shots

- Drop images into a folder under `films/` 
- Describe the shot, audio, actions, etc. 
- Set the shared duration and resolution above the model toggles in the sidebar. Models that cannot use those settings are disabled. The first Generate button queues one take per selected model. The second queues four per model. Each take is a separate Fal request.
- Choose a take by model and status in the shot’s dropdown. Preview it, trim it, and click **Add to timeline** when you have the take you want.

## Editing

- Move the pointer across a generated video to scrub through its frames
- Click and drag left-to-right across a generated video to set its in and out points
- Add trimmed clips to a single global timeline
- Drop an audio file into the film's folder for soundtrack
- Export sends finished video to `exports/`
