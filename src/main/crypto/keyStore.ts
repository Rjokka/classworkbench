import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export class EncryptionUnavailableError extends Error {
  constructor(message = '系统加密服务不可用，无法安全保护本地数据库密钥') {
    super(message)
    this.name = 'EncryptionUnavailableError'
  }
}

export class KeyDecryptError extends Error {
  constructor(message = '数据库密钥解密失败：可能是 Windows 账户已变更或密钥文件损坏') {
    super(message)
    this.name = 'KeyDecryptError'
  }
}

export interface KeyProtector {
  readonly name: string
  isAvailable(): boolean
  encryptString(plain: string): Buffer
  decryptString(encrypted: Buffer): string
}

/** 生产环境使用 Electron safeStorage（Windows 下为 DPAPI，与当前 Windows 账户绑定）。 */
export function createSafeStorageProtector(safeStorage: {
  isEncryptionAvailable: () => boolean
  encryptString: (plain: string) => Buffer
  decryptString: (encrypted: Buffer) => string
}): KeyProtector {
  return {
    name: 'safeStorage',
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encryptString: (plain) => safeStorage.encryptString(plain),
    decryptString: (encrypted) => safeStorage.decryptString(encrypted)
  }
}

/**
 * 仅用于非 Windows 开发环境（Linux/macOS 未打包时）的本地保护器。
 * 它把密钥放在 secrets/dev.key 并限制权限，绝不会在 Windows 生产构建中启用。
 */
export function createDevFileProtector(keyFilePath: string): KeyProtector {
  return {
    name: 'dev-file',
    isAvailable: () => true,
    encryptString: (plain) => {
      mkdirSync(dirname(keyFilePath), { recursive: true })
      const key = existsSync(keyFilePath) ? readFileSync(keyFilePath) : randomBytes(32)
      if (!existsSync(keyFilePath)) {
        writeFileSync(keyFilePath, key, { mode: 0o600 })
        try {
          chmodSync(keyFilePath, 0o600)
        } catch {
          /* ignore */
        }
      }
      const data = Buffer.from(plain, 'utf8')
      const out = Buffer.alloc(data.length)
      for (let i = 0; i < data.length; i++) out[i] = data[i] ^ key[i % key.length]
      return out
    },
    decryptString: (encrypted) => {
      if (!existsSync(keyFilePath)) throw new KeyDecryptError('开发密钥文件不存在')
      const key = readFileSync(keyFilePath)
      const out = Buffer.alloc(encrypted.length)
      for (let i = 0; i < encrypted.length; i++) out[i] = encrypted[i] ^ key[i % key.length]
      return out.toString('utf8')
    }
  }
}

function atomicWrite(path: string, data: Buffer | string): void {
  const tmp = `${path}.tmp-${process.pid}`
  writeFileSync(tmp, data, { mode: 0o600 })
  renameSync(tmp, path)
  try {
    chmodSync(path, 0o600)
  } catch {
    /* ignore */
  }
}

export class FileKeyStore {
  private protector: KeyProtector
  private dbKeyPath: string
  private credentialsPath: string

  constructor(protector: KeyProtector, dbKeyPath: string, credentialsPath: string) {
    this.protector = protector
    this.dbKeyPath = dbKeyPath
    this.credentialsPath = credentialsPath
  }

  private assertAvailable(): void {
    if (!this.protector.isAvailable()) {
      throw new EncryptionUnavailableError(
        this.protector.name === 'safeStorage'
          ? 'Windows 凭据保护（DPAPI / safeStorage）当前不可用，已阻止打开数据库。请确认以正常 Windows 用户登录后重试；应用不会降级为明文存储。'
          : '系统加密服务不可用，已阻止打开数据库；应用不会降级为明文存储。'
      )
    }
  }

  getOrCreateDbKey(): string {
    this.assertAvailable()
    mkdirSync(dirname(this.dbKeyPath), { recursive: true })
    if (existsSync(this.dbKeyPath)) {
      let decrypted: string
      try {
        decrypted = this.protector.decryptString(readFileSync(this.dbKeyPath))
      } catch (err) {
        if (err instanceof KeyDecryptError) throw err
        throw new KeyDecryptError()
      }
      const key = decrypted.trim()
      if (!/^[0-9a-f]{64}$/i.test(key)) {
        throw new KeyDecryptError('数据库密钥文件格式异常，已阻止打开数据库；原文件未被删除。')
      }
      return key
    }
    const key = randomBytes(32).toString('hex')
    const encrypted = this.protector.encryptString(key)
    atomicWrite(this.dbKeyPath, encrypted)
    return key
  }

  private loadCredentials(): Record<string, string> {
    if (!existsSync(this.credentialsPath)) return {}
    try {
      this.assertAvailable()
      const decrypted = this.protector.decryptString(readFileSync(this.credentialsPath))
      const parsed = JSON.parse(decrypted)
      if (parsed && typeof parsed === 'object') {
        const out: Record<string, string> = {}
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v) out[k] = v
        }
        return out
      }
      return {}
    } catch {
      // 凭据文件损坏时不崩溃、不覆盖原文件，按无凭据处理并让用户重新填写
      return {}
    }
  }

  private saveCredentials(map: Record<string, string>): void {
    this.assertAvailable()
    mkdirSync(dirname(this.credentialsPath), { recursive: true })
    const encrypted = this.protector.encryptString(JSON.stringify(map))
    atomicWrite(this.credentialsPath, encrypted)
  }

  getApiKey(modelId: string): string | undefined {
    const map = this.loadCredentials()
    return map[modelId]
  }

  setApiKey(modelId: string, apiKey: string): void {
    const map = this.loadCredentials()
    if (apiKey) map[modelId] = apiKey
    else delete map[modelId]
    this.saveCredentials(map)
  }

  deleteApiKey(modelId: string): void {
    const map = this.loadCredentials()
    if (modelId in map) {
      delete map[modelId]
      this.saveCredentials(map)
    }
  }

  clearAllCredentials(): void {
    if (existsSync(this.credentialsPath)) {
      try {
        this.assertAvailable()
        this.saveCredentials({})
      } catch {
        /* ignore */
      }
    }
  }
}
