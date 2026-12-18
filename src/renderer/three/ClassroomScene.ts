import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Seat, SeatingPlan, Student } from '@shared/types'

export interface SceneCallbacks {
  onSeatClick: (seatId: string) => void
  onSwap: (srcSeatId: string, dstSeatId: string) => void
  onAssignStudent: (studentId: string, seatId: string) => void
}

interface SeatVisual {
  seatId: string
  rowNo: number
  colNo: number
  group: THREE.Group
  desk: THREE.Mesh
  chair: THREE.Mesh
  chairBack: THREE.Mesh
  studentGroup: THREE.Group
  nameSprite: THREE.Sprite
  lockRing: THREE.Mesh
  selectedRing: THREE.Mesh
  hitMesh: THREE.Mesh
  seat: Seat | null
}

const FONT_FAMILY = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif'

function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function hexToNumber(hex: string, fallback: number): number {
  const clean = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback
  return parseInt(clean, 16)
}

export function detectWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false })
    return !!gl
  } catch {
    return false
  }
}

export class ClassroomScene {
  private container: HTMLElement
  private callbacks: SceneCallbacks
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private visuals = new Map<string, SeatVisual>()
  private hitMeshes: THREE.Mesh[] = []
  private layoutKey = ''
  private plan: SeatingPlan | null = null
  private students = new Map<string, Student>()
  private selectedSeatId: string | null = null
  private dragState: {
    seatId: string
    hasStudent: boolean
    startX: number
    startY: number
    moved: boolean
  } | null = null
  private dragTargetRing: THREE.Mesh
  private dragTargetSeatId: string | null = null
  private raf = 0
  private resizeObserver: ResizeObserver | null = null
  private textureCache = new Map<string, THREE.CanvasTexture>()
  private disposables: { dispose: () => void }[] = []
  private disposed = false
  private obliquePos = new THREE.Vector3(8, 12, 18)
  private obliqueTarget = new THREE.Vector3(0, 0.5, 0)
  private topPos = new THREE.Vector3(0, 20, 0.01)
  private currentView: 'oblique' | 'top' = 'oblique'

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container
    this.callbacks = callbacks
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true })
    } catch (err) {
      throw new Error(`WebGL 初始化失败：${(err as Error).message}`)
    }
    if (!renderer.capabilities.isWebGL2) {
      renderer.dispose()
      throw new Error('当前环境不支持 WebGL2')
    }
    this.renderer = renderer
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0xf3f7fd, 1)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.outline = 'none'
    renderer.domElement.style.touchAction = 'none'
    container.appendChild(renderer.domElement)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0xf3f7fd)
    this.scene.fog = new THREE.Fog(0xf3f7fd, 40, 75)

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200)
    this.camera.position.copy(this.obliquePos)

    this.controls = new OrbitControls(this.camera, renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.maxPolarAngle = Math.PI / 2.06
    this.controls.minDistance = 4
    this.controls.maxDistance = 60
    this.controls.target.copy(this.obliqueTarget)
    this.controls.update()

    const hemi = new THREE.HemisphereLight(0xffffff, 0xdbe8f8, 1.35)
    this.scene.add(hemi)
    const dir = new THREE.DirectionalLight(0xffffff, 1.5)
    dir.position.set(8, 16, 10)
    this.scene.add(dir)
    const fill = new THREE.DirectionalLight(0xfff5e8, 0.5)
    fill.position.set(-10, 8, -6)
    this.scene.add(fill)

    const dragGeo = new THREE.RingGeometry(0.92, 1.12, 40)
    const accent = hexToNumber(cssVar('--primary', '#3b82f6'), 0x3b82f6)
    const dragMat = new THREE.MeshBasicMaterial({ color: accent, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    this.dragTargetRing = new THREE.Mesh(dragGeo, dragMat)
    this.dragTargetRing.rotation.x = -Math.PI / 2
    this.dragTargetRing.position.y = 0.06
    this.dragTargetRing.visible = false
    this.scene.add(this.dragTargetRing)
    this.disposables.push(dragGeo, dragMat)

    this.bindEvents()
    this.resize()
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.animate()
  }

  private bindEvents(): void {
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.onPointerDown)
    el.addEventListener('pointermove', this.onPointerMove)
    el.addEventListener('pointerup', this.onPointerUp)
    el.addEventListener('pointercancel', this.onPointerCancel)
    el.addEventListener('dragover', this.onDragOver)
    el.addEventListener('drop', this.onDrop)
    this.disposables.push({
      dispose: () => {
        el.removeEventListener('pointerdown', this.onPointerDown)
        el.removeEventListener('pointermove', this.onPointerMove)
        el.removeEventListener('pointerup', this.onPointerUp)
        el.removeEventListener('pointercancel', this.onPointerCancel)
        el.removeEventListener('dragover', this.onDragOver)
        el.removeEventListener('drop', this.onDrop)
      }
    })
  }

  private setPointerFromEvent(e: PointerEvent | DragEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
  }

  private raycastSeat(e: PointerEvent | DragEvent): string | null {
    this.setPointerFromEvent(e)
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false)
    if (!hits.length) return null
    return (hits[0].object.userData.seatId as string) ?? null
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return
    const seatId = this.raycastSeat(e)
    if (!seatId) return
    const visual = this.visuals.get(seatId)
    const hasStudent = !!visual && visual.studentGroup.visible
    this.dragState = { seatId, hasStudent, startX: e.clientX, startY: e.clientY, moved: false }
    // 命中座位时暂时禁用相机旋转，避免与座位拖拽冲突
    this.controls.enabled = false
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragState) return
    const dx = e.clientX - this.dragState.startX
    const dy = e.clientY - this.dragState.startY
    if (!this.dragState.moved && Math.hypot(dx, dy) > 6 && this.dragState.hasStudent) {
      this.dragState.moved = true
      this.renderer.domElement.style.cursor = 'grabbing'
    }
    if (this.dragState.moved) {
      const target = this.raycastSeat(e)
      const visual = target ? this.visuals.get(target) : null
      if (target && visual && target !== this.dragState.seatId && !visual.desk.userData.disabled) {
        this.dragTargetSeatId = target
        this.dragTargetRing.position.x = visual.group.position.x
        this.dragTargetRing.position.z = visual.group.position.z
        this.dragTargetRing.visible = true
      } else {
        this.dragTargetSeatId = null
        this.dragTargetRing.visible = false
      }
    }
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragState) return
    const state = this.dragState
    this.dragState = null
    this.controls.enabled = true
    this.dragTargetRing.visible = false
    this.renderer.domElement.style.cursor = 'grab'
    const target = this.dragTargetSeatId
    this.dragTargetSeatId = null
    if (state.moved) {
      if (target && target !== state.seatId) {
        this.callbacks.onSwap(state.seatId, target)
      }
    } else {
      // 未移动视为点击
      const seatId = this.raycastSeat(e) ?? state.seatId
      this.callbacks.onSeatClick(seatId)
    }
  }

  private onPointerCancel = (): void => {
    this.dragState = null
    this.controls.enabled = true
    this.dragTargetRing.visible = false
    this.renderer.domElement.style.cursor = 'grab'
  }

  private onDragOver = (e: DragEvent): void => {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    const target = this.raycastSeat(e)
    const visual = target ? this.visuals.get(target) : null
    if (target && visual && !visual.desk.userData.disabled) {
      this.dragTargetRing.position.x = visual.group.position.x
      this.dragTargetRing.position.z = visual.group.position.z
      this.dragTargetRing.visible = true
    } else {
      this.dragTargetRing.visible = false
    }
  }

  private onDrop = (e: DragEvent): void => {
    e.preventDefault()
    this.dragTargetRing.visible = false
    const studentId = e.dataTransfer?.getData('text/student-id')
    if (!studentId) return
    const seatId = this.raycastSeat(e)
    if (seatId) this.callbacks.onAssignStudent(studentId, seatId)
  }

  private computeCoords(plan: SeatingPlan) {
    const spacingX = 1.72
    const spacingZ = 1.95
    const aisleGap = 0.88
    const aisles = (plan.layout.aisles ?? []).filter((a) => a >= 1 && a < plan.cols)
    const totalW = plan.cols * spacingX + aisles.length * aisleGap
    const totalD = plan.rows * spacingZ
    const xForCol = (col: number) => {
      const before = aisles.filter((a) => a < col).length
      return -totalW / 2 + spacingX / 2 + (col - 1) * spacingX + before * aisleGap
    }
    const zForRow = (row: number) => -totalD / 2 + spacingZ / 2 + (row - 1) * spacingZ
    return { totalW, totalD, xForCol, zForRow }
  }

  private makeBoardTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 320
    const ctx = canvas.getContext('2d')!
    const accent = cssVar('--primary', '#3b82f6')
    ctx.fillStyle = accent
    ctx.fillRect(0, 0, 1024, 320)
    ctx.strokeStyle = '#e4efff'
    ctx.lineWidth = 10
    ctx.strokeRect(18, 18, 988, 284)
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 88px ${FONT_FAMILY}`
    ctx.fillText('讲 台 · 前 方', 512, 140)
    ctx.font = `400 34px ${FONT_FAMILY}`
    ctx.fillStyle = '#dbeafe'
    ctx.fillText('ClassWorkbench · 教室座位', 512, 236)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }

  private getNameTexture(key: string, text: string, variant: 'normal' | 'disabled' | 'empty'): THREE.CanvasTexture {
    const cacheKey = `${variant}|${key}|${text}`
    const cached = this.textureCache.get(cacheKey)
    if (cached) return cached
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 160
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, 512, 160)
    const bg = variant === 'disabled' ? '#eef2f7' : '#ffffff'
    const border = variant === 'disabled' ? '#d5e0ef' : '#c7dcfd'
    const textColor = variant === 'disabled' ? '#8494a8' : '#172335'
    ctx.fillStyle = bg
    ctx.strokeStyle = border
    ctx.lineWidth = 8
    const r = 34
    ctx.beginPath()
    ctx.moveTo(r, 10)
    ctx.lineTo(512 - r, 10)
    ctx.quadraticCurveTo(502, 10, 502, 10 + r)
    ctx.lineTo(502, 150 - r)
    ctx.quadraticCurveTo(502, 150, 512 - r, 150)
    ctx.lineTo(r, 150)
    ctx.quadraticCurveTo(10, 150, 10, 150 - r)
    ctx.lineTo(10, 10 + r)
    ctx.quadraticCurveTo(10, 10, r, 10)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = textColor
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    let size = 76
    ctx.font = `700 ${size}px ${FONT_FAMILY}`
    while (ctx.measureText(text).width > 448 && size > 34) {
      size -= 4
      ctx.font = `700 ${size}px ${FONT_FAMILY}`
    }
    ctx.fillText(text, 256, 82)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    this.textureCache.set(cacheKey, tex)
    return tex
  }

  private rebuild(plan: SeatingPlan): void {
    // 清理旧场景对象
    for (const v of this.visuals.values()) {
      this.scene.remove(v.group)
    }
    this.visuals.clear()
    this.hitMeshes = []
    if (this.plan) {
      // 重新创建前清理旧的静态对象（保留灯光/拖拽环）
      const toRemove: THREE.Object3D[] = []
      this.scene.children.forEach((child) => {
        if ((child as any).userData?.isStaticClassroom) toRemove.push(child)
      })
      toRemove.forEach((o) => this.scene.remove(o))
    }
    this.plan = plan
    const { totalW, totalD, xForCol, zForRow } = this.computeCoords(plan)
    this.layoutKey = `${plan.rows}-${plan.cols}-${(plan.layout.aisles ?? []).join(',')}`

    const staticGroup = new THREE.Group()
    staticGroup.userData.isStaticClassroom = true
    this.scene.add(staticGroup)

    const floorMat = new THREE.MeshLambertMaterial({ color: 0xeef3fa })
    const floorGeo = new THREE.BoxGeometry(totalW + 4.5, 0.2, totalD + 5.5)
    const floor = new THREE.Mesh(floorGeo, floorMat)
    floor.position.set(0, -0.1, 0.2)
    staticGroup.add(floor)
    this.disposables.push(floorGeo, floorMat)

    const wallMat = new THREE.MeshLambertMaterial({ color: 0xfbfdff })
    const wallGeo = new THREE.BoxGeometry(totalW + 4.5, 4.6, 0.25)
    const wall = new THREE.Mesh(wallGeo, wallMat)
    wall.position.set(0, 2.3, -totalD / 2 - 2.3)
    staticGroup.add(wall)
    this.disposables.push(wallGeo, wallMat)

    const boardMat = new THREE.MeshBasicMaterial({ map: this.makeBoardTexture() })
    const boardGeo = new THREE.PlaneGeometry(Math.min(7.5, totalW * 0.6), Math.min(2.5, 2.5))
    const board = new THREE.Mesh(boardGeo, boardMat)
    board.position.set(0, 2.45, -totalD / 2 - 2.15)
    staticGroup.add(board)
    this.disposables.push(boardGeo, boardMat)

    const podiumMat = new THREE.MeshLambertMaterial({ color: 0xcdbb9b })
    const podiumGeo = new THREE.BoxGeometry(2.9, 0.72, 1.15)
    const podium = new THREE.Mesh(podiumGeo, podiumMat)
    podium.position.set(0, 0.36, -totalD / 2 - 1.05)
    staticGroup.add(podium)
    const podiumTopMat = new THREE.MeshLambertMaterial({ color: 0xe4d5ba })
    const podiumTopGeo = new THREE.BoxGeometry(3.1, 0.1, 1.3)
    const podiumTop = new THREE.Mesh(podiumTopGeo, podiumTopMat)
    podiumTop.position.set(0, 0.77, -totalD / 2 - 1.05)
    staticGroup.add(podiumTop)
    this.disposables.push(podiumGeo, podiumMat, podiumTopGeo, podiumTopMat)

    // 共享几何体与材质
    const deskGeo = new THREE.BoxGeometry(1.32, 0.09, 0.76)
    const deskMat = new THREE.MeshLambertMaterial({ color: 0xe6d3b3 })
    const deskMatDisabled = new THREE.MeshLambertMaterial({ color: 0xd8dee8 })
    const deskLegGeo = new THREE.BoxGeometry(0.08, 0.68, 0.62)
    const deskLegMat = new THREE.MeshLambertMaterial({ color: 0xb7a383 })
    const chairGeo = new THREE.BoxGeometry(0.62, 0.08, 0.56)
    const chairMat = new THREE.MeshLambertMaterial({ color: 0xa9c0e0 })
    const chairBackGeo = new THREE.BoxGeometry(0.62, 0.5, 0.08)
    const bodyGeo = new THREE.CapsuleGeometry(0.2, 0.34, 4, 10)
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x7aa5e8 })
    const headGeo = new THREE.SphereGeometry(0.17, 16, 12)
    const headMat = new THREE.MeshLambertMaterial({ color: 0xf6e6d6 })
    const hitGeo = new THREE.BoxGeometry(1.5, 1.5, 1.5)
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    const lockGeo = new THREE.RingGeometry(0.88, 0.99, 32)
    const lockMat = new THREE.MeshBasicMaterial({ color: 0xd9a441, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    const selGeo = new THREE.RingGeometry(1.0, 1.16, 40)
    const selMat = new THREE.MeshBasicMaterial({ color: hexToNumber(cssVar('--primary', '#3b82f6'), 0x3b82f6), side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
    this.disposables.push(
      deskGeo, deskMat, deskMatDisabled, deskLegGeo, deskLegMat, chairGeo, chairMat,
      chairBackGeo, bodyGeo, bodyMat, headGeo, headMat, hitGeo, hitMat, lockGeo, lockMat, selGeo, selMat
    )

    for (let r = 1; r <= plan.rows; r++) {
      for (let c = 1; c <= plan.cols; c++) {
        const group = new THREE.Group()
        const x = xForCol(c)
        const z = zForRow(r)
        group.position.set(x, 0, z)

        const desk = new THREE.Mesh(deskGeo, deskMat)
        desk.position.set(0, 0.72, 0)
        group.add(desk)
        const legL = new THREE.Mesh(deskLegGeo, deskLegMat)
        legL.position.set(-0.56, 0.34, 0)
        group.add(legL)
        const legR = new THREE.Mesh(deskLegGeo, deskLegMat)
        legR.position.set(0.56, 0.34, 0)
        group.add(legR)
        const chair = new THREE.Mesh(chairGeo, chairMat)
        chair.position.set(0, 0.44, 0.62)
        group.add(chair)
        const chairBack = new THREE.Mesh(chairBackGeo, chairMat)
        chairBack.position.set(0, 0.7, 0.88)
        group.add(chairBack)

        const studentGroup = new THREE.Group()
        const body = new THREE.Mesh(bodyGeo, bodyMat)
        body.position.set(0, 0.96, 0.6)
        const head = new THREE.Mesh(headGeo, headMat)
        head.position.set(0, 1.42, 0.6)
        studentGroup.add(body, head)
        studentGroup.visible = false
        group.add(studentGroup)

        const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: true }))
        nameSprite.position.set(0, 2.02, 0.45)
        nameSprite.scale.set(1.38, 0.43, 1)
        nameSprite.visible = false
        group.add(nameSprite)

        const lockRing = new THREE.Mesh(lockGeo, lockMat)
        lockRing.rotation.x = -Math.PI / 2
        lockRing.position.y = 0.035
        lockRing.visible = false
        group.add(lockRing)

        const selectedRing = new THREE.Mesh(selGeo, selMat)
        selectedRing.rotation.x = -Math.PI / 2
        selectedRing.position.y = 0.045
        selectedRing.visible = false
        group.add(selectedRing)

        const hitMesh = new THREE.Mesh(hitGeo, hitMat)
        hitMesh.position.set(0, 0.8, 0.15)
        hitMesh.userData.seatId = `${r}-${c}`
        group.add(hitMesh)
        this.hitMeshes.push(hitMesh)

        this.scene.add(group)
        const seatId = `${r}-${c}`
        this.visuals.set(seatId, {
          seatId,
          rowNo: r,
          colNo: c,
          group,
          desk,
          chair,
          chairBack,
          studentGroup,
          nameSprite,
          lockRing,
          selectedRing,
          hitMesh,
          seat: null
        })
        // 默认空位外观
        desk.material = deskMat
        desk.userData.disabled = false
      }
    }

    // 相机预设
    const height = Math.max(9, totalD * 1.08)
    this.obliqueTarget.set(0, 0.55, -0.25)
    this.obliquePos.set(totalW * 0.42, height, totalD * 0.86 + 4.2)
    this.topPos.set(0, Math.max(totalW, totalD) * 1.38, 0.01)
    this.setView(this.currentView)
  }

  updateData(plan: SeatingPlan, seats: Seat[], students: Student[]): void {
    if (this.disposed) return
    this.students = new Map(students.map((s) => [s.id, s]))
    const key = `${plan.rows}-${plan.cols}-${(plan.layout.aisles ?? []).join(',')}`
    if (!this.plan || this.layoutKey !== key) {
      this.rebuild(plan)
    } else {
      this.plan = plan
    }
    const seatMap = new Map(seats.map((s) => [`${s.rowNo}-${s.colNo}`, s]))
    for (const visual of this.visuals.values()) {
      const seat = seatMap.get(`${visual.rowNo}-${visual.colNo}`)
      if (!seat) continue
      visual.seat = seat
      const disabled = seat.isDisabled
      const student = seat.studentId ? this.students.get(seat.studentId) : null
      visual.desk.material = disabled ? (visual.desk.material as any) && (this.getDeskDisabledMat(visual.desk)) : this.getDeskNormalMat(visual.desk)
      visual.desk.userData.disabled = disabled
      visual.chair.visible = !disabled
      visual.chairBack.visible = !disabled
      visual.studentGroup.visible = !!student && !disabled
      visual.lockRing.visible = !!seat.isLocked && !disabled
      visual.selectedRing.visible = seat.id === this.selectedSeatId && !disabled
      if (disabled) {
        visual.nameSprite.visible = true
        const tex = this.getNameTexture('__disabled__', '不可用', 'disabled')
        const mat = visual.nameSprite.material as THREE.SpriteMaterial
        mat.map = tex
        mat.needsUpdate = true
        visual.nameSprite.scale.set(1.3, 0.4, 1)
      } else if (student) {
        visual.nameSprite.visible = true
        const tex = this.getNameTexture(student.id, student.name, 'normal')
        const mat = visual.nameSprite.material as THREE.SpriteMaterial
        mat.map = tex
        mat.needsUpdate = true
        visual.nameSprite.scale.set(1.42, 0.45, 1)
      } else {
        visual.nameSprite.visible = false
      }
    }
  }

  private deskMats: { normal?: THREE.MeshLambertMaterial; disabled?: THREE.MeshLambertMaterial } = {}
  private getDeskNormalMat(mesh: THREE.Mesh): THREE.Material {
    if (!this.deskMats.normal) {
      this.deskMats.normal = mesh.material as THREE.MeshLambertMaterial
    }
    return this.deskMats.normal
  }
  private getDeskDisabledMat(_mesh: THREE.Mesh): THREE.Material {
    if (!this.deskMats.disabled) {
      this.deskMats.disabled = new THREE.MeshLambertMaterial({ color: 0xd8dee8 })
      this.disposables.push(this.deskMats.disabled)
    }
    return this.deskMats.disabled
  }

  setSelected(seatId: string | null): void {
    this.selectedSeatId = seatId
    for (const v of this.visuals.values()) {
      v.selectedRing.visible = v.seatId === seatId && !v.seat?.isDisabled
    }
  }

  setView(view: 'oblique' | 'top' | 'reset'): void {
    this.currentView = view === 'top' ? 'top' : 'oblique'
    if (this.currentView === 'top') {
      this.camera.position.copy(this.topPos)
      this.controls.target.set(0, 0, 0)
    } else {
      this.camera.position.copy(this.obliquePos)
      this.controls.target.copy(this.obliqueTarget)
    }
    this.controls.update()
  }

  resize(): void {
    if (this.disposed) return
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private animate = (): void => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.animate)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  exportPng(width = 2400, height = 1500): string {
    if (this.disposed) return ''
    const el = this.renderer.domElement
    const prevW = el.clientWidth || this.container.clientWidth
    const prevH = el.clientHeight || this.container.clientHeight
    const prevPixelRatio = this.renderer.getPixelRatio()
    const prevPos = this.camera.position.clone()
    const prevTarget = this.controls.target.clone()
    const prevView = this.currentView

    // 隐藏选中高亮、锁定环与拖拽提示
    for (const v of this.visuals.values()) {
      v.selectedRing.visible = false
      v.lockRing.visible = false
    }
    this.dragTargetRing.visible = false

    this.renderer.setPixelRatio(1)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.camera.position.copy(this.obliquePos)
    this.controls.target.copy(this.obliqueTarget)
    this.camera.lookAt(this.obliqueTarget)
    this.renderer.render(this.scene, this.camera)
    const dataUrl = el.toDataURL('image/png')

    // 恢复
    this.renderer.setPixelRatio(prevPixelRatio)
    this.renderer.setSize(prevW, prevH, false)
    this.camera.aspect = prevW / prevH
    this.camera.updateProjectionMatrix()
    this.camera.position.copy(prevPos)
    this.controls.target.copy(prevTarget)
    this.currentView = prevView
    for (const v of this.visuals.values()) {
      v.lockRing.visible = !!v.seat?.isLocked && !v.seat?.isDisabled
      v.selectedRing.visible = v.seatId === this.selectedSeatId && !v.seat?.isDisabled
    }
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
    return dataUrl
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.resizeObserver?.disconnect()
    for (const d of this.disposables) {
      try {
        d.dispose()
      } catch {
        /* ignore */
      }
    }
    for (const tex of this.textureCache.values()) tex.dispose()
    this.textureCache.clear()
    this.controls.dispose()
    this.renderer.dispose()
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement)
    }
  }
}
