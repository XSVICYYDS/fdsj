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

function onMessage(e) {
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
  readyTimer = setTimeout(() => {
    if (!ready.value) failed.value = true
  }, 15000)
})

onUnmounted(() => {
  window.removeEventListener('message', onMessage)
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
        <button class="mission-exit" @click="forfeit">{{ mission.kind === 'expedition' ? '收兵' : '放弃' }}</button>
      </header>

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
