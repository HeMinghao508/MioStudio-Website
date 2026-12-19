(() => {
  'use strict'
  const section = document.querySelector('#speed')
  const find = selector => section.querySelector(selector)
  const film = find('#speed-film')
  const videos = Array.from(film.querySelectorAll('video'))
  const picker = find('.rates')
  const choices = Array.from(picker.querySelectorAll('button'))
  const play = find('#speed-toggle')
  const sound = find('#speed-volume')
  const soundText = sound.querySelector('span')
  const error = find('.error')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const observe = 'IntersectionObserver' in window
  let visible = !observe
  let intent = 'auto'
  // false is an explicit mute. null is the browser's temporary autoplay block.
  let audible = true
  let current = videos[0]
  let requested = current
  let transition

  function state() {
    const playing = !requested.paused
    play.classList.toggle('playing',playing)
    play.setAttribute('aria-label',playing ? play.dataset.pause : play.dataset.play)
    sound.classList.toggle('audible',!!audible)
    soundText.textContent = audible ? sound.dataset.off : sound.dataset.on
  }
  function sync() {
    const v = requested
    const automatic = !motion.matches && !navigator.connection?.saveData && observe
    const run = visible && !document.hidden && (intent === 'play' || (intent === 'auto' && automatic))
    if (!run) {
      v.pause()
      if (intent !== 'pause') audible ??= true
    }
    v.muted = !audible
    if (run && v.paused) v.play().catch(reason => {
      if (v !== requested || !visible || document.hidden || intent === 'pause') return
      // Retry once without sound, keeping the same position and play intent.
      if (reason.name === 'NotAllowedError' && audible) {
        audible = null
        sync()
      } else state()
    })
    state()
  }
  function toggle() {
    intent = requested.paused ? 'play' : 'pause'
    if (intent === 'play') audible ??= true
    sync()
  }
  function mark(video) {
    choices.forEach((button,i)=>button.setAttribute('aria-pressed',String(videos[i] === video)))
    picker.style.setProperty('--selection',videos.indexOf(video)*100+'%')
    picker.setAttribute('aria-busy',String(video !== current))
  }
  function show(video) {
    if (video !== requested || video.seeking || video.readyState < 2) return
    if (current !== video) {
      transition?.cancel()
      const previous = current
      current = video
      for (const v of videos) {
        v.classList.toggle('previous', v === previous)
        v.setAttribute('aria-hidden', String(v !== current))
      }
      // Preserve the last decoded frame underneath the new one until opaque.
      if (!motion.matches && !document.hidden && current.animate) {
        transition = current.animate([{opacity:0},{opacity:1}],{duration:135,easing:'ease-out'})
        transition.onfinish = () => previous.classList.remove('previous')
      } else previous.classList.remove('previous')
      mark(current)
    }
    state()
  }
  function failed(video) {
    if (video !== requested) return
    error.querySelector('a').href = video.src
    error.hidden = false
    if (current !== video) {
      video.pause()
      video.muted = true
      requested = current
      mark(current)
      sync()
    }
  }
  function select(index) {
    const next = videos[index]
    audible ??= true
    if (intent === 'auto') intent = 'play'
    error.hidden = true
    if (next !== requested) {
      // These are separately rendered videos, not browser playbackRate values.
      // Only the first pass exists at 1×. Start it again beyond its last frame.
      const sourceTime = current.currentTime * Number(current.dataset.speed)
      requested.pause()
      requested.muted = true
      requested = next
      mark(next)
      if (next !== current) {
        next.preload = 'auto'
        if (next.error || next.networkState === 0) next.load()
        const offset = sourceTime / Number(next.dataset.speed)
        const duration = next.duration || (next === videos[0] ? 968/60 : Infinity)
        next.currentTime = offset >= duration ? 0 : offset
        show(next)
      }
    }
    sync()
  }

  for (const v of videos) {
    v.controls = false
    v.muted = v !== current
    v.setAttribute('aria-hidden',String(v !== current))
    v.addEventListener('click',toggle)
    for (const event of ['loadeddata','seeked','canplay']) v.addEventListener(event,()=>show(v))
    v.addEventListener('error',()=>failed(v))
    v.addEventListener('play',state)
    v.addEventListener('pause',state)
  }
  choices.forEach((button,i)=>button.addEventListener('click',()=>select(i)))
  play.addEventListener('click',toggle)
  sound.addEventListener('click',()=>{
    audible = !audible
    if (intent === 'auto') intent = 'play'
    sync()
  })
  picker.hidden = find('.transport').hidden = false
  if (observe) {
    const near = new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return
      videos[0].poster = film.dataset.poster
      near.disconnect()
    },{rootMargin:'240px'})
    near.observe(film)
    new IntersectionObserver(([entry])=>{
      // A sliver of video should not start playback from either direction.
      // In landscape the full video can be taller than the screen.
      const threshold = Math.min(entry.boundingClientRect.height, entry.rootBounds?.height ?? innerHeight) / 2
      const wasVisible = visible
      visible = entry.isIntersecting && entry.intersectionRect.height >= threshold
      if (visible && !motion.matches && !navigator.connection?.saveData) {
        for (const v of videos) if (v.preload === 'none') v.preload = 'auto'
      }
      sync()
      if (wasVisible && !visible) film.dispatchEvent(new Event('speedleave'))
    },{threshold:[0,.15,.25,.35,.4,.5]}).observe(film)
  } else videos[0].poster = film.dataset.poster
  document.addEventListener('visibilitychange',sync)
  motion.addEventListener('change',()=>{
    if (motion.matches) transition?.cancel()
    sync()
  })
  sync()
})()
