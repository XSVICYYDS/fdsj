<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { missionUrl, missionProgressText } from '../game/mission.js'

const props = defineProps({
  mission: { type: Object, required: true }
})
const emit = defineEmits(['finish'])

const url = computed(() => missionUrl(props.mission))
const progress = ref({})
const ready = ref(false)
const failed = ref(false)
let readyTimer = null

const progressText = computed(() => missionProgressText(props.mission, progress.value))
const pct = computed(() => {
  const p = progressText.value
  if (!p || !p.max) return 0
  return Math.max(0, Math.min(100, Math.round((p.value / p.max) * 100)))
})

// 小游戏本身要求横屏；竖屏时在外层明确提示，避免误以为游戏出错
const portraitPhone = ref(false)
function checkOrientation() {
  portraitPhone.value = window.innerWidth < 640 && window.innerHeight > window.innerWidth
}

function onMessage(e) {
  // 只接受同源 iframe 的消息；file:// 下 origin 为 "null"，与 location.origin 相等，仍成立。
  if (e.origin !== window.location.origin) return
  const d = e.data
  if (!d || d.source !== 'fdsj-stage' || d.stage !== props.mission.stage) return
  if (d.type === 'ready') {
    ready.value = true
    failed.value = false
    if (readyTimer) clearTimeout(readyTimer)
    return
  }
  if (d.type === 'progress') {
    progress.value = d.payload || {}
    return
  }
  if (d.type === 'error') {
    failed.value = true
    return
  }
  if (d.type === 'end') {
    // 小游戏自己判定结束了：立即回写
    emit('finish', d.payload || {})
  }
}

function forfeit() {
  emit('finish', { ...progress.value, forfeit: true })
}

onMounted(() => {
  window.addEventListener('message', onMessage)
  window.addEventListener('resize', checkOrientation)
  window.addEventListener('orientationchange', checkOrientation)
  checkOrientation()
  readyTimer = setTimeout(() => {
    if (!ready.value) failed.value = true
  }, 15000)
})

onUnmounted(() => {
  window.removeEventListener('message', onMessage)
  window.removeEventListener('resize', checkOrientation)
  window.removeEventListener('orientationchange', checkOrientation)
  if (readyTimer) clearTimeout(readyTimer)
})

watch(() => props.mission, () => {
  progress.value = {}
  ready.value = false
  failed.value = false
})
</script>

<template>
  <div class="mission-layer">
    <div class="mission-shell">
      <header class="mission-head">
        <span class="mission-title">{{ mission.title }}</span>
        <span class="mission-goal">{{ mission.goal }}</span>
        <span class="mission-meter" v-if="progressText">{{ progressText.text }}</span>
        <button class="mission-exit" @click="forfeit">{{ mission.kind === 'expedition' ? '收兵并结算' : '放弃' }}</button>
      </header>

      <div class="rotate-hint" v-if="portraitPhone">请横屏游玩 · 旋转手机后自动继续</div>

      <div class="mission-stage">
        <iframe :src="url" title="mission" allow="fullscreen; pointer-lock"></iframe>

        <div class="mission-wait" v-if="!ready && !failed">
          <p>它在等你。</p>
        </div>

        <div class="mission-wait" v-if="failed">
          <p v-if="mission.kind === 'finale'">门后一片空白。</p>
          <p v-else>这里没有回应。</p>
          <button class="adr-btn" @click="forfeit">
            {{ mission.kind === 'finale' ? '摸黑跨过去' : '退回去' }}
          </button>
        </div>
      </div>

      <div class="mission-bar" v-if="progressText">
        <div class="mission-bar-fill" :style="{ width: pct + '%' }"></div>
      </div>
    </div>
  </div>
</template>
