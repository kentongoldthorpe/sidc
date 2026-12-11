// Finds the tutorial folder beside the app (D130). A page opened from a file cannot read a file by
// name, but it can run a script: tutorial/tutorial.js sets window.COA_BUILDER_TUTORIAL, and a folder
// that is not there is simply a script that does not load.
import { readTutorial } from '../files/tutorial.js';

/** @returns {Promise<{ tutorial: object | null, problem: string | null }>} */
export function loadTutorial(doc = document, src = 'tutorial/tutorial.js') {
  const win = doc.defaultView;
  return new Promise((resolve) => {
    const done = () => {
      const data = win.COA_BUILDER_TUTORIAL;
      if (data === undefined) { resolve({ tutorial: null, problem: null }); return; }
      const r = readTutorial(data);
      resolve(r.ok ? { tutorial: r.tutorial, problem: null } : { tutorial: null, problem: r.reason });
    };
    const script = doc.createElement('script');
    script.src = src;
    script.onload = done;
    script.onerror = () => resolve({ tutorial: null, problem: null });
    doc.head.append(script);
  });
}
