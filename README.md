<p align="center">
  <img src="docs/banner.png" alt="Papa Fini, music downloader for pure vibes" width="100%">
</p>

# Music_Downloader_Ableton

Papa Fini is a small desktop app for Mac and Windows. Paste a link, pick WAV, MP3, M4A or MP4, and drag the finished song into Ableton Live.

For private use. Only download music you are allowed to use.

## The app

The interface is in German.

| Start | Loading |
| :---: | :---: |
| <img width="420" src="docs/start.png" alt="Start page with the cup, the link field and the format choice"> | <img width="420" src="docs/loading.png" alt="A running download shown as a waveform, finished songs below"> |
| Paste a link and choose a format | The waveform fills up while the song loads |

| Recent | Help |
| :---: | :---: |
| <img width="420" src="docs/recent.png" alt="List of the songs downloaded since the app was opened"> | <img width="420" src="docs/help.png" alt="Help page with three handwritten steps"> |
| Drag a song from the list into Ableton. The list is never stored | Three steps and what to do if something fails |

## The design

The cup, the icons and the letters were drawn on paper by hand and turned into vector graphics and a font of their own.

<img src="docs/design.png" alt="Colour palette, drawings and the handwritten alphabet" width="100%">

## Develop

Needs Node.js and a Mac.

```sh
npm install
npm run tools      # downloads yt-dlp, ffmpeg and deno into vendor/
npm start
```

## Test

```sh
npm test
npm run build:mac && npm run test:e2e   # clicks through the real app, needs internet
```

## Build

```sh
npm run build:mac   # dist/mac-arm64/Papa Fini.app
npm run build:win   # dist/Papa-Fini-Setup.exe
```

The UI font Figtree is licensed under the SIL Open Font License, see `ui/fonts/figtree-LICENSE.txt`.
