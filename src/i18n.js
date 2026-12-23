export const T = {
  hu: {
    title: 'Hógömb', to: 'Kinek adod?', toHint: 'Anna', msg: 'Mit írjon ki a hó?', msgHint: 'Boldog karácsonyt!', from: 'Kitől?', fromHint: 'a neved',
    copy: 'Link másolása', copied: 'A link a vágólapon van', copyBy: 'Másold ki ezt a linket:', shake: 'Rázd meg', sound: 'Zene', soundOn: 'Zene be', soundOff: 'Zene ki', save: 'Kép mentése', lang: 'English',
    arrived: (n) => `${n}, ezt a hógömböt neked küldték.`, arrivedFrom: (n, f) => `${n}, ezt a hógömböt ${f} küldte neked.`, open: 'Rázd meg!', again: 'Még egyszer', reply: 'Küldök én is egyet',
    kinds: { village: 'Alföldi falu', alpine: 'Hegyi falu', nordic: 'Északi kikötő', town: 'Kisváros' },
    moods: { night: 'kék éjszakában', dawn: 'hajnalban', morning: 'fehér délelőttben', dusk: 'alkonyatban', aurora: 'sarki fény alatt' },
    count: (i) => `${i.houses} ház, ${i.trees} fa, ${i.windows} világos ablak`, hidden: 'Valaki elbújt benne. Ha látod, koppints rá.',
    guests: { fox: 'egy róka', deer: 'egy szarvas', snowman: 'egy hóember', cat: 'egy macska a háztetőn', hedgehog: 'egy sündisznó, almával', bear: 'egy alvó medve', sleigh: 'a Mikulás szánja', whale: 'egy bálna a jég alatt', globe: 'egy hógömb a hógömbben', dragon: 'egy alvó sárkány', ufo: 'egy eltévedt űrhajó' },
    found: (g) => `Megtaláltad: ${g}.`, plate: (f) => `szeretettel, ${f}`, nogl: 'Ehhez a hógömbhöz WebGL2 kell. Próbáld meg egy frissebb Chrome, Firefox vagy Safari böngészőben.',
    help: 'Húzd: forog. Rángasd: kavarog a hó. Görgess: közelebb hajolsz.', default: 'Karácsony',
  },
  en: {
    title: 'Hógömb', to: 'Who is it for?', toHint: 'Anna', msg: 'What should the snow write?', msgHint: 'Merry Christmas!', from: 'From?', fromHint: 'your name',
    copy: 'Copy link', copied: 'The link is on your clipboard', copyBy: 'Copy this link:', shake: 'Shake it', sound: 'Music', soundOn: 'Music on', soundOff: 'Music off', save: 'Save picture', lang: 'Magyar',
    arrived: (n) => `${n}, someone sent you this snow globe.`, arrivedFrom: (n, f) => `${n}, ${f} sent you this snow globe.`, open: 'Shake it!', again: 'Once more', reply: 'Send one back',
    kinds: { village: 'A village on the plain', alpine: 'A mountain village', nordic: 'A northern harbour', town: 'A small town' },
    moods: { night: 'on a blue night', dawn: 'at daybreak', morning: 'on a white morning', dusk: 'at dusk', aurora: 'under the northern lights' },
    count: (i) => `${i.houses} houses, ${i.trees} trees, ${i.windows} lit windows`, hidden: 'Somebody is hiding in it. Tap them if you see them.',
    guests: { fox: 'a fox', deer: 'a deer', snowman: 'a snowman', cat: 'a cat on the roof', hedgehog: 'a hedgehog with an apple', bear: 'a sleeping bear', sleigh: "Santa's sleigh", whale: 'a whale under the ice', globe: 'a snow globe in the snow globe', dragon: 'a sleeping dragon', ufo: 'a lost spaceship' },
    found: (g) => `You found ${g}.`, plate: (f) => `with love, ${f}`, nogl: 'This snow globe needs WebGL2. Please try a recent Chrome, Firefox or Safari.',
    help: 'Drag to turn. Jerk it to stir the snow. Scroll to lean closer.', default: 'Christmas',
  },
};
