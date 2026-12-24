(() => {
  'use strict'
  const one = selector => document.querySelector(selector)
  const many = selector => Array.from(document.querySelectorAll(selector))
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const supportsIO = 'IntersectionObserver' in window

  const header = one('.bar')
  const menu = one('.hamburger')
  function menuOpen(open) {
    header.classList.toggle('open', open)
    menu.setAttribute('aria-expanded', String(open))
  }
  menu.addEventListener('click', () => {
    const open = !header.classList.contains('open')
    menuOpen(open)
    if (open) one('nav a').focus({preventScroll:true})
  })
  document.addEventListener('click', event => {
    if (!event.target.closest('.hamburger')) menuOpen(false)
  })
  header.addEventListener('focusout', event => {
    if (!header.contains(event.relatedTarget)) menuOpen(false)
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && header.classList.contains('open')) {
      menuOpen(false)
      menu.focus()
    }
  })
  matchMedia('(max-width:880px)').addEventListener('change', () => menuOpen(false))
  const language = one('.language')
  const alternate = language.href
  const syncLanguage = () => { language.href = alternate + location.hash }
  syncLanguage()
  addEventListener('hashchange', syncLanguage)

  if (supportsIO && !motion.matches) {
    const reveal = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (!isIntersecting) continue
        target.classList.add('visible')
        reveal.unobserve(target)
      }
    })
    // Reveal each part once. Keep deep links, restored scroll positions and
    // keyboard destinations readable without playing an entrance over them.
    const parts = many('[data-reveal], .copy, .canvas h2, .canvas .wrap > p:first-of-type, .ratios, .faq h2, .faq > div, .get > img, .get h2, .get .actions')
    const upcoming = parts.filter(el => el.getBoundingClientRect().top >= innerHeight)
    for (const el of upcoming) {
      el.classList.add('reveal')
      reveal.observe(el)
    }
    motion.addEventListener('change', event => {
      if (!event.matches) return
      reveal.disconnect()
      for (const el of upcoming) el.classList.add('visible')
    })
  }

  function fill(range) {
    const fraction = (range.valueAsNumber - +range.min) / (+range.max - +range.min)
    range.style.setProperty('--filled', `${fraction * 100}%`)
  }
  const gap = one('#gap')
  const output = one('.timing b')
  const result = one('.result')
  function updateGap() {
    output.textContent = gap.valueAsNumber.toFixed(2)
    result.style.setProperty('--gap', `${gap.valueAsNumber * 35}%`)
    gap.setAttribute('aria-valuetext', output.parentNode.textContent)
    fill(gap)
  }
  gap.addEventListener('input', updateGap)
  updateGap()

  const demos = many('.demo video')
  function demoPlayer(section) {
    const find = selector => section.querySelector(selector)
    const clip = find('video')
    const speeds = many('#speed-film video')
    let speedHasAudio = false
    const chapters = Array.from(section.querySelectorAll('.chapter'))
    const notes = chapters.map(chapter=>chapter.querySelector('.chapter-body'))
    const group = find('.chapters')
    const toggle = find('.toggle')
    const volume = find('.volume')
    let visible = !supportsIO
    let userPaused = false
    let userStarted = false
    let pendingTime = null
    let activeChapter = 0
    let frame

    function selectTime(time) {
      const index = chapters.findLastIndex(button => Number(button.dataset.start) <= time)
      if (activeChapter !== index && index >= 0) {
        chapters[activeChapter].setAttribute('aria-pressed', 'false')
        chapters[index].setAttribute('aria-pressed', 'true')
        activeChapter = index
      }
    }

    // A denied autoplay request leaves the poster and the explicit play control.
    function playPreview() {
      clip.play().catch(() => {})
    }
    function syncPreview() {
      const automatic = !motion.matches && !navigator.connection?.saveData && supportsIO
      const yieldAudio = !clip.muted && speedHasAudio
      if (!yieldAudio && visible && !document.hidden && !userPaused && (userStarted || automatic))
        playPreview()
      else clip.pause()
    }
    // Don't restart a second soundtrack when the visitor pauses or mutes
    // the speed demo. Wait for it to leave or an explicit walkthrough action.
    function yieldToSpeed({target}) {
      if (target.paused || target.muted) return
      speedHasAudio = true
      if (!clip.muted) clip.pause()
    }
    for (const video of speeds) {
      video.addEventListener('play',yieldToSpeed)
      video.addEventListener('volumechange',yieldToSpeed)
    }
    one('#speed-film').addEventListener('speedleave',()=>{
      speedHasAudio = false
      if (visible && !clip.muted) syncPreview()
    })
    function takeAudio() {
      if (clip.muted) return
      speedHasAudio = false
      for (const other of demos) if (other !== clip) other.muted = true
      for (const video of speeds) if (!video.muted) video.pause()
    }
    function choose(time) {
      if (clip.readyState >= 1) clip.currentTime = time
      else {
        pendingTime = time
        if (clip.networkState !== 2) clip.load()
      }
      selectTime(time)
    }
    function start() {
      userStarted = true
      userPaused = false
      takeAudio()
      playPreview()
    }
    function togglePreview() {
      if (clip.paused) start()
      else {
        userPaused = true
        clip.pause()
      }
    }
    function renderTime(now, decoded) {
      frame = undefined
      if (pendingTime === null && !clip.seeking) selectTime(decoded?.mediaTime ?? clip.currentTime)
      if (!clip.paused) frame = clip.requestVideoFrameCallback
        ? clip.requestVideoFrameCallback(renderTime)
        : requestAnimationFrame(renderTime)
    }
    function state() {
      toggle.classList.toggle('playing', !clip.paused)
      toggle.setAttribute('aria-label', clip.paused ? toggle.dataset.play : toggle.dataset.pause)
      if (!chapters.length) return
      if (frame !== undefined) {
        if (clip.cancelVideoFrameCallback) clip.cancelVideoFrameCallback(frame)
        else cancelAnimationFrame(frame)
      }
      renderTime()
    }
    function syncSound() {
      volume.classList.toggle('audible', !clip.muted)
      volume.setAttribute('aria-label', clip.muted ? volume.dataset.on : volume.dataset.off)
    }
    clip.controls = false
    clip.muted = true
    find('.transport').hidden = false
    // Measure only when the text reflows (e.g. a new font or viewport).
    // All chapter states occupy the same space, even midway through a swap.
    function reserveNotes() {
      const height = Math.max(...notes.map(note=>note.offsetHeight))
      group.style.setProperty('--note', height+'px')
    }
    section.classList.add('interactive')
    if (group) {
      if ('ResizeObserver' in window) {
        const resize = new ResizeObserver(reserveNotes)
        for (const note of notes) resize.observe(note)
      } else addEventListener('resize',reserveNotes)
      reserveNotes()
    }
    clip.addEventListener('play', state)
    clip.addEventListener('pause', state)
    clip.addEventListener('volumechange', syncSound)
    clip.addEventListener('loadedmetadata', () => {
      if (pendingTime !== null) {
        clip.currentTime = pendingTime
        pendingTime = null
      }
    })
    chapters.forEach(button => button.addEventListener('click', () => {
      choose(+button.dataset.start)
      start()
    }))
    toggle.addEventListener('click', togglePreview)
    clip.addEventListener('click', togglePreview)
    volume.addEventListener('click', () => {
      clip.muted = !clip.muted
      takeAudio()
    })
    if (clip.dataset.poster) {
      if (supportsIO) {
        const near = new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting) return
          if (!clip.readyState) clip.poster = clip.dataset.poster
          near.disconnect()
        }, {rootMargin:'80px'})
        near.observe(clip)
      } else clip.poster = clip.dataset.poster
    }
    motion.addEventListener('change', syncPreview)
    document.addEventListener('visibilitychange',syncPreview)

    const error = () => { find('.error').hidden = false }
    clip.addEventListener('error',error)
    clip.querySelector('source').addEventListener('error',error)
    if (supportsIO) {
      new IntersectionObserver(([entry])=>{
        visible = entry.isIntersecting && entry.intersectionRatio >= .25
        syncPreview()
      }, {threshold:[0,.25]}).observe(clip)
    }
  }
  many('.demo').forEach(demoPlayer)
})()
