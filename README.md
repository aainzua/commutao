# Commutao

App Android para compartir los gastos del coche entre quienes van juntos al trabajo. El conductor apunta quién ha venido y la app calcula cuánto le debe cada uno a final de mes, con el detalle de cada viaje.

React Native 0.76 con Material 3 y Kotlin, sobre la misma base que Fichao. Solo la instala el conductor. No tiene cuentas ni servidor: los datos se quedan en el móvil e Internet solo se usa para buscar actualizaciones en GitHub.

## Instalar y actualizar

Descarga `Commutao.apk` de la [última release](https://github.com/aainzua/commutao/releases/latest) y ábrelo en el móvil. Las siguientes versiones se instalan desde **Ajustes → Actualizaciones**, que comprueba la suma SHA-256 antes de abrir el instalador. También funciona con Obtainium.

## Cómo se usa

1. **Coche**: escribe el modelo y se rellena una estimación de consumo y desgaste. Añade seguro, ITV, impuesto y km al año.
2. **Depósito**: importe y litros del que estás usando. Cada viaje toma el precio del depósito en uso ese día.
3. **Personas y ruta**: quién viene, los km de cada tramo, dónde sube y baja cada uno y los desvíos.
4. **Apuntar viaje**: marca quién ha venido y si ha sido ida, vuelta o las dos. El recordatorio diario permite hacerlo desde la notificación.
5. **Fin de mes**: envía las cuentas a cada persona por WhatsApp, cierra el mes y apunta los pagos.

Las reglas de reparto están en [docs/REPARTO.md](docs/REPARTO.md).

## Código

| Ruta | Contenido |
| --- | --- |
| `src/costs.js` | Coste por km y reparto de un viaje. Funciones puras |
| `src/ledger.js` | Viajes, saldos, cierre de mes y resumen. Funciones puras |
| `src/estimates.js` | Estimaciones por tipo de coche y modelos conocidos |
| `src/*Screen.js`, `src/TripForm.js`, `src/ui.js` | Interfaz |
| `android/.../Store.kt` | Guardado atómico en el móvil |
| `android/.../Updater.kt` | Actualizaciones desde GitHub Releases |
| `android/.../Reminder.kt` | Alarma y notificación con acciones, sin arrancar React Native |
| `android/.../CommutaoModule.kt` | Puente con React Native y copias de seguridad |

React Native es el único que escribe los datos. La notificación solo deja una entrada en una bandeja aparte, que la app incorpora al abrirse sin duplicar viajes.

## Compilar

Necesitas Node 22 o superior, JDK 17 y el SDK de Android con plataforma 35 y Build Tools 35.0.0. Indica el SDK en `android/local.properties` o en `ANDROID_HOME`.

```powershell
npm ci
npm test
$env:JAVA_HOME = "$env:LOCALAPPDATA\Programs\jdk-17"
cd android
.\gradlew.bat :app:assembleRelease "-PreactNativeArchitectures=arm64-v8a,armeabi-v7a"
```

El APK queda en `android/app/build/outputs/apk/release/app-release.apk`.

Sin configurar nada se firma con la clave de desarrollo del equipo. Ese APK sirve para probar, pero no se puede instalar encima de una release porque la firma es distinta.

## Publicar una versión

```powershell
git tag v0.2.0
git push origin v0.2.0
```

El workflow `.github/workflows/release.yml` pasa los tests, compila, firma y publica `Commutao.apk` y `SHA256SUMS.txt`. La versión sale del tag.

Firma con estos secretos del repositorio, y falla si no están: `COMMUTAO_KEYSTORE_BASE64`, `COMMUTAO_STORE_PASSWORD`, `COMMUTAO_KEY_ALIAS` y `COMMUTAO_KEY_PASSWORD`. **Guarda una copia del keystore fuera de GitHub**: sin él, nadie podrá actualizar sin desinstalar.
