// The templates are the manifest for the player, the studio and live cameras.
// Loading in parallel with async=false preserves classic script execution order.
window.MissionAssets = (() => {
  const marker = document.getElementById('mission-styles');
  const styles = [...marker.content.children];
  const scripts = [...document.getElementById('mission-scripts').content.children];
  const available = new Set();
  const jobs = new Map();
  const loading = new Map();
  const matches = (node, game) => !node.dataset.games ||
    node.dataset.games.split(' ').includes(game);
  const cameraBase = [...document.querySelectorAll('link[rel=stylesheet],script[data-camera]')];
  function camera(game) {
    const links = cameraBase.filter(el => el.tagName === 'LINK');
    links.splice(links.findIndex(el => el.href.includes('/hall.css')), 0, ...styles.filter(el => matches(el,game)));
    const sources = [...cameraBase.filter(el => el.tagName === 'SCRIPT'),
      ...scripts.filter(el => el.hasAttribute('data-camera') && matches(el,game))];
    return { styles: links.map(el => el.outerHTML).join(''), scripts: sources.map(el => el.outerHTML).join('') };
  }

  function load(node) {
    if (loading.has(node)) return loading.get(node);
    // Some scripts capture dependencies immediately. If a dependency failed,
    // retry it before executing the dependent script for the first time.
    const dependency = node.dataset.requires;
    const before = dependency
      ? load(scripts.find(el => el.getAttribute('src').startsWith('/' + dependency + '.js?')))
      : Promise.resolve();
    const promise = before.then(() => new Promise((resolve, reject) => {
      const script = node.tagName === 'SCRIPT';
      const el = document.createElement(script ? 'script' : 'link');
      el.onload = resolve;
      el.onerror = () => {
        el.remove();
        reject(new Error('無法下載機關資源'));
      };
      if (script) {
        el.async = false;
        el.src = node.getAttribute('src');
        document.head.append(el);
      } else {
        el.rel = 'stylesheet';
        el.href = node.getAttribute('href');
        const index = styles.indexOf(node);
        el.dataset.sheet = index;
        const after = [...document.querySelectorAll('link[data-sheet]')].find(item => +item.dataset.sheet > index);
        (after || marker).before(el);
      }
    })).catch(error => {
      loading.delete(node);
      throw error;
    });
    loading.set(node, promise);
    return promise;
  }
  function prepare(game) {
    if (jobs.has(game)) return jobs.get(game);
    const assets = [...styles, ...scripts].filter(el => matches(el,game));
    const job = Promise.all(assets.map(load)).then(() => {
      if (!window.MinigameUI) throw new Error('機關尚未就緒');
      available.add(game);
    }).catch(err => {
      jobs.delete(game);
      throw err;
    });
    jobs.set(game, job);
    return job;
  }

  return { camera, prepare, ready: game => available.has(game) };
})();
