# Deep Court / Vispadel

An underwater doubles padel game with fish players, glass rebounds, and bubbly sound. Play against three AI fish in Arcade or Match mode.

The game and its documentation are in [trunk](trunk/README.md).

## Run locally

With Node.js 20 or newer:

```sh
cd trunk
npm start
```

Open http://127.0.0.1:8080. No dependencies need to be installed.

## Publish on GitHub Pages

Push this repository to GitHub with `main` as its default branch. Under **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source. Run **Publish game to GitHub Pages** in the Actions tab, or push another commit to `main`.

The workflow checks the JavaScript, runs the gameplay tests, and publishes the game. The deployment's **github-pages** environment provides the shareable URL. Future pushes to `main` repeat these checks and update the game automatically.

To prepare the same static files locally:

```sh
cd trunk
npm run build
```

`trunk/dist/` contains the complete website, including the images and MP3s. Asset paths are relative, so the game also works under a project path such as `/vispadel/`.
