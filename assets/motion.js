(() => {
  'use strict'
  const one = selector => document.querySelector(selector)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const story = one('.story')
  const stage = one('.stage')
  const shell = one('.shell')
  const film = one('#reel')
  const reelButton = one('#reel-toggle')
  const nativeButton = one('.timeline-toggle')
  const head = one('.playhead')
  const bar = one('.bar')
  // Decode the responsive editor image before the scroll first exposes it.
  one('.shell img').decode?.().catch(()=>{})
  const formats = one('.formats')
  const formatButton = one('#format-toggle')
  const videos = Array.from(formats.querySelectorAll('video'))
  const choices = Array.from(document.querySelectorAll('[data-ratio]'))
  const picker = one('.ratios')
  const mix = (a,b,t) => a+(b-a)*t
  const clamp = t => Math.max(0,Math.min(1,t))
  const smooth = t => { t = clamp(t); return t*t*(3-2*t) }

  // WPF's preview and timeline coordinates in the 1568 × 980 editor layout.
  // One video runs on its own clock. Scrolling only changes its screen rectangle.
  const preview = {x:244.106667, y:116, width:714.666667}
  let layout
  let animation, lastTick, travel, previousY
  let velocity = 0
  let inEditor = false
  let frameId

  // Build the digit columns once. Move their layers without laying out new
  // text or invalidating the editor surface on every video frame.
  function counter(selector, count) {
    const strip = document.createElement('i')
    strip.textContent = Array.from({length:count},(_,i)=>String(i).padStart(2,'0')).join('\n')
    one(selector).append(strip)
    let previous
    return value => {
      if (value === previous) return
      strip.style.transform = `translate3d(0,${-100*value/count}%,0)`
      previous = value
    }
  }
  const seconds = counter('.seconds',17)
  const hundredths = counter('.hundredths',100)
  function drawTime() {
    if (!inEditor) return
    const time = Math.min(film.currentTime,16.483917)
    const x = (109 - 7 + 1426 * time / 16.483917) * layout.w / 1568
    head.style.transform = `translate3d(${x}px,0,0)`
    const ticks = Math.round(time*100)
    seconds(Math.floor(ticks/100))
    hundredths(ticks%100)
  }
  function followTime() {
    drawTime()
    if (inEditor && !film.paused && film.requestVideoFrameCallback) {
      frameId = film.requestVideoFrameCallback(followTime)
    }
  }
  function refreshClock() {
    if (frameId !== undefined) film.cancelVideoFrameCallback(frameId)
    frameId = undefined
    followTime()
  }
  film.addEventListener('playing',refreshClock)
  film.addEventListener('pause',refreshClock)
  if (!film.requestVideoFrameCallback) film.addEventListener('timeupdate',drawTime)

  function measure() {
    const {width:w,height:h} = stage.getBoundingClientRect()
    const header = bar.offsetHeight
    const pin = Math.max(header + 10, Math.min((innerHeight-h+header-52)/2, innerHeight*.26))
    const rect = story.getBoundingClientRect()
    const start = Math.max(1,rect.top + scrollY - pin)
    const hold = Math.max(1,rect.height - h)
    // Ease the two velocity changes at the edges of the sticky interval.
    const shoulder = Math.min(68, h*.11, hold*.15, (pin-header-4)*4)
    layout = {w,h,start,hold,shoulder,exit:start+hold+h+pin}
    stage.style.setProperty('--pin',pin+'px')
    if (animation) cancelAnimationFrame(animation)
    previousY = undefined
    position(performance.now())
    drawTime()
    story.classList.add('measured')
  }

  function shoulderOffset(distance, radius) {
    return Math.max(0, radius - Math.abs(distance)) ** 2 / (4 * radius)
  }
  function position(now) {
    animation = undefined
    const {w,h,start,hold,shoulder} = layout
    const y = Math.max(0,scrollY)
    const bounded = Math.min(y,start+hold+shoulder)
    const target = motion.matches ? 1 : Math.min(1,(y-start)/hold)
    if (bounded === previousY && travel === target) return
    document.body.classList.toggle('scrolled',y>12)

    // One continuous, critically damped coordinate covers the approach, the
    // curved path into the editor and its reverse. Never filter page scroll.
    if (previousY === undefined || motion.matches || y > layout.exit) {
      travel = target
      velocity = 0
    } else {
      const dt = Math.min(32,Math.max(1,now-lastTick))
      const rate = 1/33
      const decay = Math.exp(-rate*dt)
      const offset = travel-target
      const step = (velocity+rate*offset)*dt
      travel = target+(offset+step)*decay
      velocity = (velocity-rate*step)*decay
      if (Math.abs(target-travel)<.0005 && Math.abs(velocity)<.00002) {
        travel = target
        velocity = 0
      } else animation = requestAnimationFrame(position)
    }
    lastTick = now
    const shift = motion.matches ? 0 : shoulderOffset(y-start,shoulder) - shoulderOffset(y-start-hold,shoulder)
    if (bounded !== previousY) {
      // Apply the offset to existing layers without transforming the entire
      // sticky surface. Its hit target must follow the transport icon.
      shell.style.translate = nativeButton.style.translate = '0 ' + shift + 'px'
      previousY = bounded
    }

    const approach = smooth(1+travel*hold/start)
    const dock = smooth(travel/.94)
    const reveal = smooth((travel-.055)/.74)
    const scale = w/1568
    const wide = w * mix(w < 720 ? .995 : .962, .82, approach)
    // Move the centre slightly ahead of the horizontal framing. Interpolate
    // magnification geometrically so the last few pixels decelerate gently.
    const videoWidth = wide * (preview.width*scale/wide) ** dock
    const centerX = mix(w/2,(preview.x+preview.width/2)*scale,smooth((travel-.035)/.90))
    const centerY = mix(Math.max(h/2,wide*.375),(preview.y+preview.width*.375)*scale,smooth(travel/.85))
    const x = centerX-videoWidth/2
    const v = centerY-videoWidth*.375
    film.style.transform = `translate3d(${x}px,${v+shift}px,0) scale(${videoWidth/w})`
    shell.style.opacity = reveal
    // Follow the rendered corner without scaling the button or its hit area.
    reelButton.style.transform = `translate3d(${x+videoWidth}px,${v+videoWidth*.75+shift}px,0)`
    stage.classList.toggle('docked',dock>.99)
    if (inEditor !== (reveal>0)) {
      inEditor = reveal>0
      refreshClock()
    }
  }
  function schedule() {
    if (animation) return
    lastTick = performance.now()
    animation = requestAnimationFrame(position)
  }
  addEventListener('scroll',schedule,{passive:true})
  addEventListener('resize',measure)
  addEventListener('pageshow',measure)
  if ('ResizeObserver' in window) {
    const resize = new ResizeObserver(measure)
    resize.observe(story)
    resize.observe(one('.intro'))
  }
  measure()

  // Scroll into view to start. An explicit pause survives scrolling and tab switches.
  function playback(container, button, current, paint) {
    let visible = false
    let preference = 'auto'
    function state() {
      const playing = !current().paused
      const label = playing ? button.dataset.pause : button.dataset.play
      button.classList.toggle('playing', playing)
      button.setAttribute('aria-label',label)
      paint?.(playing,label)
    }
    function sync() {
      const automatic = !motion.matches && !navigator.connection?.saveData
      const run = visible && !document.hidden &&
        (preference === 'play' || (preference === 'auto' && automatic))
      const v = current()
      if (run) {
        v.muted = true
        if (v.paused) v.play().catch(state)
      } else v.pause()
      state()
    }
    function toggle() {
      preference = current().paused ? 'play' : 'pause'
      sync()
    }
    button.addEventListener('click',toggle)
    container.addEventListener('play',state,true)
    container.addEventListener('pause',state,true)
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry])=>{
        visible = entry.isIntersecting && entry.intersectionRatio > 0
        sync()
      },{threshold:[0,.01]}).observe(container)
    } else {
      visible = true
      sync()
    }
    return {sync,toggle}
  }

  // Begin on the overview shot, then play the complete 16.5-second loop.
  film.addEventListener('loadedmetadata',()=>{
    if (film.currentTime < .1) film.currentTime = 3.32
  },{once:true})
  const hero = playback(stage,reelButton,()=>film,(playing,label)=>{
    stage.classList.toggle('running',playing)
    nativeButton.setAttribute('aria-label',label)
  })
  nativeButton.addEventListener('click',hero.toggle)
  film.addEventListener('click',hero.toggle)
  // The frame can reshape before the new video takes over the playback controls.
  const selected = () => formats.querySelector('video[aria-hidden=false]')
  const canvases = playback(formats,formatButton,selected)
  for (const v of videos) {
    v.controls = false
    v.addEventListener('click',canvases.toggle)
  }

  // Keep the old movie visible until the requested encode has a decoded frame
  // at the same project time. Superseded selections must never take over.
  let change, blend, requested
  const error = one('.canvas .error')
  function mark(index) {
    choices.forEach((choice,n)=>choice.setAttribute('aria-pressed',String(n===index)))
  }
  function switchTo(index) {
    requested = index
    mark(index)
    if (blend) {
      // A quick reversal unwinds from the current opacity. A third choice
      // waits for the short dissolve, keeping at most two decoders running.
      const back = selected() === videos[index]
      if (back !== (blend.playbackRate < 0)) {
        blend.reverse()
        formats.dataset.current = back ? index : videos.indexOf(blend.effect.target)
      }
      return
    }
    change?.abort()
    change = new AbortController()
    const {signal} = change
    const next = videos[index]
    const previous = selected()
    function failed() {
      if (signal.aborted) return
      blend?.cancel()
      blend = null
      next.pause()
      formats.dataset.current = videos.indexOf(previous)
      picker.removeAttribute('aria-busy')
      mark(videos.indexOf(previous))
      error.hidden = false
      change.abort()
    }
    function finish() {
      if (signal.aborted) return
      change.abort()
      blend?.cancel()
      blend = null
      if (Number(formats.dataset.current) === index) {
        previous.pause()
        previous.setAttribute('aria-hidden','true')
        next.setAttribute('aria-hidden','false')
        canvases.sync()
      } else next.pause()
      if (requested !== Number(formats.dataset.current)) switchTo(requested)
    }
    function ready() {
      // Compensate for slow random access once, without chasing a moving
      // playhead forever when the connection cannot keep up.
      const drift = previous.currentTime - next.currentTime
      if (!corrected && (Math.abs(drift) > .05 || (previous.paused && Math.abs(drift) > .016))) {
        corrected = true
        return seek(previous.paused ? 0 : Math.min(.055,(performance.now()-started)/1000))
      }
      picker.removeAttribute('aria-busy')
      formats.dataset.current = index
      if (motion.matches || document.hidden || !next.animate) return finish()
      // The moving original stays fully opaque underneath the incoming film.
      // Match pauses during the dissolve, including when scrolled out of view.
      function follow() {
        if (previous.paused) next.pause()
        else next.play().catch(()=>{})
      }
      previous.addEventListener('pause',follow,{signal})
      previous.addEventListener('play',follow,{signal})
      follow()
      // Let the moving crop bring the two versions closer in scale before
      // crossing the point where both layers are equally visible.
      blend = next.animate([{opacity:0,zIndex:1},{opacity:1,zIndex:1}],
        {duration:170,easing:'cubic-bezier(.77,.02,.65,1)',fill:'forwards'})
      blend.onfinish = finish
    }
    let started, corrected = false
    function seek(lead = 0) {
      started = performance.now()
      const time = Math.min((previous.currentTime + lead) % next.duration, next.duration-.017)
      if (!next.seeking && Math.abs(next.currentTime-time)<.016 && next.readyState>=2) return ready()
      next.addEventListener('seeked',ready,{once:true,signal})
      next.currentTime = Math.max(0,time)
    }
    error.hidden = true
    if (previous===next) {
      picker.removeAttribute('aria-busy')
      return
    }
    picker.setAttribute('aria-busy','true')
    next.addEventListener('error',failed,{once:true,signal})
    if (next.readyState>=1) seek()
    else {
      next.addEventListener('loadedmetadata',()=>seek(),{once:true,signal})
      next.preload = 'auto'
      next.load()
    }
  }
  choices.forEach((choice,i)=>choice.addEventListener('click',()=>switchTo(i)))

  // Preload just the landscape cut as the section approaches, even if autoplay
  // is disabled. This also provides a real first frame for manual playback.
  if ('IntersectionObserver' in window) {
    const near = new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return
      const v = selected()
      if (v.readyState===0 && v.paused) v.preload = 'metadata'
      near.disconnect()
    },{rootMargin:'260px'})
    near.observe(formats)
  }
  function sync() {
    if (motion.matches || document.hidden) blend?.finish()
    hero.sync()
    canvases.sync()
  }
  document.addEventListener('visibilitychange',sync)
  motion.addEventListener('change',()=>{measure(); sync()})
})()
