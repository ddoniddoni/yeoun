# 03. 기술 설계와 구현 계약

## 2026-12-15 필름 테두리·날짜 형식 — 설정 필드

- `CameraSettings`에 `filmEdge`(질감 양), `stampFormat`·`stampColor`(정수 선택지)를 더했다. `copyCameraSettings`는 없으면 0으로 읽고, 범위 밖·소수·문자는 '날짜 도장 모양이 올바르지 않아요.'로 거부한다. 셰이더 어댑터(`spatialEffects.ts`)도 0~2 정수를 다시 확인한다.
- 같은 설정 경로를 쓰므로 내 색감, 설정 기억, 결과 재편집, 복구, 공유 코드(46~48번)에 그대로 실린다. DB·스키마·권한·패키지 변경은 없다.
- 날짜 형식·색 선택은 날짜 도장이 켜져 있을 때만 질감 패널에 보인다. 꺼진 상태의 값은 남아 있지만 그려지지 않는다(`hasSpatialEffects`에 넣지 않음).


## 2026-12-15 내 색감 공유 코드 — 형식과 호환

- 코드: `src/domain/recipes/shareCode.ts`. `LOOK1.<본문>.<검사값>`, 본문은 UTF-8 JSON `{n 이름, f 필터 번호, l lookVersion, e engineVersion, r rendererVersion, d [[필드 번호, 값], …]}`의 base64url, 검사값은 본문의 FNV-1a 32비트(base36, 잘림·오타 확인용이며 서명이 아님). UTF-8·base64url은 직접 구현해 Hermes·Node에서 같은 바이트를 만든다(Node `Buffer`의 base64url과 호환을 테스트로 확인).
- 값: 0이 아닌 값만 원래 숫자 그대로(반올림 없음) 담아 보통 한 줄(수백 자)이다. 날짜 도장은 켜짐일 때만 1. 필드·필터 번호표(`CODE_FIELDS` 49개 — 2026-12-15 `filmEdge`·`stampFormat`·`stampColor`를 46~48번에 추가, `CODE_FILTERS` 20개)는 **추가만** 한다(순서 변경 금지, 테스트로 고정). 새 설정 필드를 만들면 표 끝에 붙여야 테스트가 통과한다.
- 가져오기: 붙여 넣은 글에서 첫 코드를 찾고(본문 4,096자 제한) 검사값 → JSON 모양 → 필드 번호·중복·유한수 → 0 기준 설정에 값 적용 → `copyCameraSettings`(look·엔진·렌더러 버전, 범위) → `recipeName` 순으로 검사한다. 알 수 없는 필터·필드 번호나 다른 렌더러·look 버전은 '다른 버전의 앱'으로, 나머지는 '잘림·바뀜'으로 거부한다. 표에 없는 키는 무시돼 설정 외 정보가 들어오지 않는다.
- 저장: 받은 설정은 기존 `RecipesStore.create`(현재 fingerprint로 직렬화)로 저장하거나 `recipeSettingsForContext`로 바로 적용한다. DB·스키마 변경 없음.
- 개인정보: 코드에는 이름과 설정만 있다. 공유는 RN `Share.share({ message })`(시스템 공유 창)이고 앱은 어디에도 전송하지 않는다. 공유 성공 여부를 단정하는 표시는 하지 않는다. 새 권한·패키지 없음(클립보드 패키지 없이 입력란 붙여 넣기).

## 2026-12-15 네컷 스트립 — 여러 컷 보관과 합치기

- 비율 메타데이터: `CaptureAspect`에 `'strip'`을 추가했다. `shotCount`(3:4·1:1 → 1, half → 2, strip → 4), `squareViewfinder`(1:1·strip), `captureFraming('strip') = 'full'`. `parseRecovery`/`parseAspect`가 `'strip'`을 받는다.
- 컨트롤러: 보관 컷이 하나에서 배열로 바뀌었다. `captureFirstExposure`는 `holdShot(…, total)`이 되어 `min(total - 1, MAX_HELD_SHOTS = 3)`장까지 보관한다. 상태의 `exposure`는 마지막 보관 컷의 가이드, 새 `heldShots`는 모든 가이드(촬영 순서). 마지막 `capture`/`captureToRoll`이 `combine([...보관 컷, 마지막 컷], snapshot)`을 부르고, 성공하면 원본과 가이드를 모두 지운다. 실패·버리기·비율 변경(`releaseExposure`)·앱 종료는 보관 컷 전부를 지운다. 이중 노출·하프의 동작은 같다(total 2).
- 합치기: `combineExposures(drafts, snapshot)`가 aspect로 고른다(strip 4장 → `joinPhotoStripJpegs`, half 2장, 그 외 2장 이중 노출). 장수가 다르면 거부한다. 스트립은 사진을 **한 장씩 읽고·디코드하고·그린 뒤 해제**해 큰 카메라 이미지가 동시에 하나만 살아 있다(스트립 surface와 함께). 결과는 `cache/yeoun-m0/<id>/photo-strip.jpg`, 픽셀은 JS로 오지 않는다.
- 배치: `photoStripLayout`(`src/rendering/reference/photoStrip.ts`). 첫 컷의 3:4 crop 가운데 정사각형(정사각 촬영과 같은 정의, `stripFrame`)이 칸 크기다. 종이 여백 0.06, 칸 사이 0.04, 아래 0.32(칸 한 변 기준), 색 `#F4F1EA`. 한 번 축소해 **1,200만 화소 이하**(반올림으로 넘으면 칸을 줄임), 확대 없음. 각 컷은 자기 정사각형을 칸에 맞춰 그린다.
- 화면: 셔터 한 번이 `stripRun`을 켜고 카운트다운(타이머 0이면 3초) → 촬영을 반복한다. 보관이 실패하거나 카운트다운이 막히면(앱 전환·패널·권한 등) 멈추고 보관 컷은 남는다. 마지막 컷은 결과 화면(또는 필름 롤)으로 간다.
- **미검증:** 12MP 네 장을 차례로 합칠 때의 시간·최대 메모리, 연속 촬영 사이 카메라 준비 시간. NOT_RUN.

## 2026-12-15 하프 프레임 — 합치기와 파일 소유권

- 비율 메타데이터: `CaptureAspect`에 `'half'`를 추가했다. `Snapshot.aspect`는 3:4가 아닐 때만 기록된다(`'1:1' | 'half'`). `parseRecovery`/`parseAspect`가 `'half'`를 받는다. 기존 기록은 그대로 열린다.
- 촬영: 이중 노출과 같은 경로를 쓴다. 첫 컷은 `captureFirstExposure`로 보관(필터 없는 3:4 가이드 포함), 두 번째 컷의 snapshot이 `aspect: 'half'`를 가지며 `combine` 포트가 `snapshot.aspect === 'half'`면 `joinHalfFrameJpegs`, 아니면 이중 노출 합성을 한다. 컨트롤러 상태·정리 규칙(실패·버리기·앱 종료 시 두 컷과 가이드 삭제)은 이중 노출과 같다.
- 배치: `halfFrameLayout`(`src/rendering/reference/halfFrame.ts`). 각 컷은 자기 3:4 camera crop(EXIF 방향 적용 후 크기)이고, 첫 컷이 세로면 좌우, 가로면 위아래로 놓는다. 사이 띠는 짧은 변의 3%, 색 `#14120F`. 전체를 한 번만 축소해 **1,200만 화소 이하**로 맞춘다(확대 없음). 두 번째 컷의 모양이 다르면 셀에 맞게 가운데를 자른다.
- 렌더: Skia 오프스크린 surface에서 셀마다 `clipRect` → 변환 → 방향 그리기 후 JPEG 95로 `cache/yeoun-m0/<id>/half-frame.jpg`(`DraftFileName`)에 쓴다. 디코드한 두 이미지와 surface는 함수 안에서 해제한다. 픽셀은 JS로 오지 않는다.
- export: `captureFraming('half') = 'full'`. 붙인 원본이 이미 잘려 있으므로 다시 자르지 않고, 효과 좌표도 `spatialGeometry(…, full=true)`로 붙인 사진 전체를 쓴다. 원본 비교 사진도 같은 framing.
- 미리보기: 하프는 정사각 띠를 쓰지 않는 3:4 미리보기다. 미리보기는 한 컷이고 저장본은 두 컷을 감싼 효과라 테두리·비네팅 등 위치가 다르다(이중 노출의 합성처럼 의도된 차이, 필터 정의·순서는 같음).
- 상호 배제: 하프와 이중 노출은 둘 다 첫 컷을 보관하므로 동시에 켜지지 않는다(화면에서 전환 시 보관 컷 해제). 비율을 바꾸면 보관 컷을 해제한다.

## 2026-12-15 여러 장 일괄 적용 — 순서와 파일 소유권

- `BatchApplier`(`src/domain/batch/batchApply.ts`)는 CaptureController와 독립된 앱 세션 객체다. 초안·결과 화면·편집 복구 기록을 만들지 않고, 사진마다 `준비 → 렌더 → 사진 앱 저장 → 작업 폴더 삭제 → picker 사본 삭제`를 한 장씩 순서대로 한다. 동시에 두 장을 디코딩하거나 렌더하지 않는다.
- 선택: `pickLibraryPhotos(20)`이 expo-image-picker의 `allowsMultipleSelection`, `selectionLimit: 20`, `orderedSelection`으로 고른 순서를 받는다. 단일 가져오기와 같은 함수(`pickPhotos`)를 쓰며 picker 사본 검사·Android 늦은 결과 정리·active 대기도 같다. 새 권한·패키지 없음(iOS PHPicker, Android 사진 선택기).
- 사진마다 새 snapshot id(`batch-…`), 새 grain seed, 날짜 도장 false(가져온 날짜는 촬영일이 아님)로 기존 `prepareLibraryPhoto`(1,200만 화소·긴 변 4,096px 제한)와 `exportPhoto`(full framing)를 그대로 쓴다. 색감은 시작할 때 한 번 동결한다(지금 색감 또는 내 색감 하나).
- 저장 성공을 확인한 뒤에만 저장 개수를 올린다. 한 장의 준비·렌더·저장 실패는 실패로 세고 다음 장을 계속한다. 저장 권한 거부는 이후 장도 같은 이유로 실패하므로 즉시 멈추고 이유를 보여 준다.
- 파일: 작업 파일은 `cache/yeoun-m0/<id>/`이고 장마다 `removeDraftDirectory(id)`로 지운다(다음 실행의 `clearPreviousSession`도 정리). picker 사본은 처리한 장은 바로, 처리하지 않은 장(멈춤·앱 이탈·권한 거부·한도 초과)은 끝날 때 모두 지운다. 앨범 원본은 지우거나 바꾸지 않는다.
- 카메라: 일괄 적용 중에는 `active=false`로 카메라를 멈추고 `CameraPauseGate`로 실제 정지를 기다린 뒤 디코딩한다. 장마다 시작 전에 앱이 foreground인지 확인하고, 아니면 멈춘다(배경 GPU 작업 금지). 멈추기·시트 닫기·안드로이드 뒤로가기는 진행 중인 장을 마친 뒤 멈춘다.
- **미검증:** 20장 선택 시 iOS picker 복사 시간과 cache 사용량(최대 20장 원본 사본이 동시에 존재), 연속 12MP 렌더의 메모리·발열, 진행 중 화면 잠금. NOT_RUN.

## 2026-12-15 필름 롤과 현상 — 저장소와 소유권

- 파일: 로컬 YeounPhotoImport 모듈에 `RollFiles.swift/kt`를 추가했다. iOS Application Support/yeoun-rolls(isExcludedFromBackup), Android noBackupFilesDir/yeoun-rolls. 복구 journal(yeoun-recovery)·작업 cache·공유 cache와 분리된다. 함수: `rollDirectoryAsync`, `keepRollFileAsync(uri, name)`(작업 cache의 `filtered(-n).jpg`만 받아 SHA-256 검증 복사, 이름은 `shot-<uuid>.jpg`), `pruneRollFilesAsync(keep)`. 복사·검증은 RecoveryFiles의 `working`/`copy`를 공유한다. 사진 바이트는 JS로 넘어오지 않는다. **네이티브 재빌드가 필요하다.**
- 기록: 같은 폴더의 `rolls.db`(SQLite, `film_roll(id, payload)`, user_version 1). 롤당 JSON 한 행이며 `parseRoll`이 화이트리스트로 다시 만든다(이름 패턴, 24장 이하, 중복 금지, sentAt/readyAt 짝, 해상도 제한).
- 촬영: `CaptureController.captureToRoll`은 일반 촬영과 같은 export(같은 필터·질감·비율·이중 노출 합성)를 만든 뒤 `keep` 콜백(`FilmRollStore.addShot` → native 복사 → 기록 쓰기)에 넘기고, 작업 파일을 모두 지운다. 결과 화면·편집 복구 journal·갤러리 저장은 없다. 기록 쓰기 실패나 크기 불일치면 복사본을 지우고 그 컷은 세지 않는다. 컷마다 grain seed를 새로 뽑아 빛샘·먼지 위치가 컷마다 다르다.
- 현상: 24번째 컷이나 '현상 맡기기'에서 `sentAt`, `readyAt = sentAt + 1시간`(개발 빌드 1분)을 기록한다. 단계는 저장값이 아니라 `rollStage(roll, now)`로 계산한다(shooting/developing/developed). 알림 권한·백그라운드 작업은 쓰지 않으며 앱이 열려 있을 때 30초마다, 앞으로 돌아올 때 갱신한다.
- 정리: 로드 때 기록에 없는 `shot-*.jpg`를 지운다. 기록 하나라도 해석에 실패하면 그 사진을 고아로 오인하지 않도록 이번 실행에서는 정리를 하지 않는다. 롤 삭제는 기록을 먼저 지우고 파일을 정리한다.
- 갤러리 저장: 기존 `saveToGallery`(쓰기 전용 경로)를 롤 파일 URI로 호출한다. 성공한 뒤에만 체크 표시·햅틱과 `saved` 기록을 남긴다. 기록만 실패하면 사진 앱에는 있으나 버튼이 다시 저장을 제안할 수 있다.
- 권한: 새 권한·패키지 없음. 롤 사진은 기기 밖으로 보내지 않는다(백업 제외).

## 2026-12-15 정사각 촬영 비율

- 비율은 look 설정(`CameraSettings`)이 아니라 촬영 메타데이터다. `Snapshot.aspect`는 정사각일 때만 `'1:1'`로 기록되고 없으면 3:4다. 그래서 내 색감·설정 기억·레시피 fingerprint·초기화는 영향을 받지 않고, 재편집은 snapshot을 유지하므로 비율을 바꾸지 않는다.
- export: `captureFraming(snapshot.aspect, imported)` → `'camera' | 'square' | 'full'`. 원본 비교 사진도 같은 framing. 가져온 사진은 비율과 관계없이 `'full'`.
- 편집 복구: `parseRecovery`가 `aspect`를 화이트리스트로 읽는다(없음/`'3:4'` → 3:4, `'1:1'`, 그 외 거부). 기존 기록은 그대로 열린다. schemaVersion은 유지.
- 미리보기: `PreviewLutRequest.square`가 camera runtime에 전달돼 효과 좌표만 바꾼다. 카메라 세션·출력 해상도·SkiaCamera 크기는 그대로이고, 화면은 3:4 뷰파인더 위아래를 `width/6` 높이의 photoMatte 띠로 가린다. 격자와 모서리 표시는 정사각형 안에 그린다. 요청 key에 비율이 포함돼 바꾸면 다시 준비 상태를 거친다.
- 이중 노출: 첫 컷 가이드는 항상 3:4로 만들고(정사각 띠가 위를 가림), 합친 사진의 비율은 두 번째 컷의 비율을 따른다.
- 비율 선택은 이번 실행 동안만 유지한다(설정 기억에 넣지 않음).

## 2026-12-15 이중 노출의 파일 소유권과 합성

- 흐름: 모드를 켜고 첫 셔터를 누르면 `CaptureController.captureFirstExposure`가 원본 JPEG(`<첫 id>/source.jpg`)와 `renderOriginal`로 만든 표시용 가이드(`comparison-original.jpg`, 무필터, 긴 변 1,600px, 3:4 crop)만 보관하고 `idle`로 돌아간다. 필터 적용·저장·복구 기록은 하지 않는다. 두 번째 `capture`는 촬영 직후 `combine` 포트로 두 원본을 합친 `<두 번째 id>/double-exposure.jpg`를 새 단일 source로 삼고 두 원본과 가이드를 지운다. 이후 필터 적용·재편집·원본 비교·편집 복구·갤러리 저장은 기존 단일 source 흐름 그대로다.
- 합성(`src/rendering/adapters/doubleExposure.ts`): 두 JPEG를 각각 EXIF 방향만 중립화해 디코딩하고, 첫 컷의 방향 적용 전체 프레임 크기 surface에 첫 컷을 그린 뒤 두 번째 컷을 cover 배치(가운데, 비율 유지)하고 `BlendMode.Screen`으로 겹친다. encoded sRGB에서 `a + b - ab`. crop은 하지 않아 이후 export의 3:4 crop이 단일 촬영과 같다. JPEG 95로 인코딩한다. RN JS runtime의 자체 Skia context에서 동기 실행되며 camera texture/frame은 넘어오지 않는다. 컷마다 16MP 제한.
- 상태: 보관 중인 첫 컷은 `CaptureState.exposure`(가이드 Output)로만 UI에 노출된다. 보관 중에는 앨범 가져오기를 막는다. 다시 누르기(`releaseExposure`), 버리기, close, 촬영 중단(epoch 변경)은 보관 파일을 모두 지운다. 합성 실패 시 두 원본을 모두 지우고 `failed`(재처리 없음)로 알린다. 첫 컷은 편집 복구에 기록되지 않아 앱이 종료되면 사라진다.
- 미리보기: 가이드는 미리보기 위에 불투명도 50% 일반 합성으로 겹쳐 보이는 구도 안내다. 저장본의 Screen 합성·필터와 같은 결과가 아니다. 프레임 픽셀은 React state로 전달하지 않는다(파일 URI만).
- 메모리: 합성 중 디코딩 이미지 2장과 전체 크기 surface/snapshot이 동시에 존재한다. 기기에서 최대 메모리와 소요 시간은 NOT_RUN.

## 2026-11-10 화면 테마

- `domain/settings/appearance.ts`는 system/light/dark만 허용하는 schemaVersion1 payload와 AppearanceStore를 제공한다. 시작 읽기 중 선택 차단, 중복 읽기/쓰기 차단, 즉시 화면 적용·비동기 저장, 실패 후 명시 재시도, 손상/미래 버전 자동 덮어쓰기 방지를 분리한다. mock 재생성은 실제 종료 후 보존 검증이 아니다.
- `appearanceRepository`는 기존 yeoun.db schema3의 app_settings에 appearance 키만 쓴다. 기존 공통 queue·bound UPSERT·exclusive transaction·read-back·commit 응답을 사용한다. 테이블 migration, 촬영 기억/레시피/즐겨찾기 키 변경은 없다.
- ThemeProvider는 store 인스턴스와 테마 context를 분리하고 화면에는 preference 변경만 전파한다. useColorScheme 구독과 Appearance.setColorScheme(light/dark/unspecified)으로 시스템 모드·수동 선택·native 대화상자에 연결한다. 설치 RN0.83.10 타입/JS/iOS/Android 구현을 확인했다. Android는 기존 RN의 MODE_NIGHT_FOLLOW_SYSTEM을 사용하며 expo-system-ui 기반 config override에 의존하지 않는다.
- 팔레트는 모듈 상수이고 스타일도 밝게/어둡게 두 번만 생성해 구독 hook에서 고른다. 카메라나 복구/레시피 provider에 theme key를 주거나 remount하지 않는다. 사진/renderer/스냅샷에 테마값을 전달하지 않는다. 상태 표시줄·Switch·TextInput 및 필터별 강조색도 테마를 따른다.
- app.json의 전역 light 고정을 제거하고 ios.userInterfaceStyle=automatic으로 설정했다. 현재 설치된 iOS 앱의 기존 Info.plist 반영은 네이티브 재빌드가 필요하다. 별도 패키지·권한·폰트/자산 추가 없음. 자동 실행 검사·빌드·Android·시스템 자동전환은 NOT_RUN. [공식/설치 근거 S53](REFERENCES.md#s53-화면-테마--2026-11-10).

## 2026-10-31 마지막 적용 사진의 지속 보관

기존 SQLite55.0.20·Crypto55.0.19와 로컬 YeounPhotoImport 모듈을 확장한다. 새 npm 패키지/권한은 없다. 아래 과거의 ‘세션 전용/복구 미구현’ 설명 중 **적용 결과가 완성된 사진**은 이 계약으로 대체한다. 미완성 첫 촬영/가져오기/렌더 작업 재개는 아직 구현하지 않는다.

- `RecoveryFiles.swift/kt`: iOS Application Support/yeoun-recovery에 isExcludedFromBackup, Android noBackupFilesDir/yeoun-recovery. 기존 작업 cache/yeoun-m0·공유 cache/yeoun-shares·즐겨찾기 DB와 분리한다. Expo FileSystem에서 임의 저장 경로 권한을 가정하지 않고 native에서 copy/restore/prune한다. directory API는 iOS에서 공백 인코딩된 file URL, Android에서 절대 경로를 반환하며 SQLite native path 처리를 확인했다. [S51](REFERENCES.md#s51-편집-복구-파일과-journal--2026-10-31).
- `recovery.db` schema1의 draft_checkpoint 단일 행, synchronous FULL, bind parameter UPSERT/DELETE. module singleton 연결과 promise queue로 startup/resume/checkpoint/save/discard를 직렬화한다. 새 DB migration은 명시 transaction이며 future DB version을 덮어쓰거나 지우지 않는다. 즐겨찾기 schema는 건드리지 않는다.
- 사진은 source/output UUID 불변 파일, 각100MiB 이하로 복사하고 네이티브 스트리밍 SHA-256·size 비교 및 파일 sync를 마친 다음 JSON row를 commit한다. 원본은 같은 session ID 내에서 재사용한다. 출력 교체 성공 뒤에만 이전 파일과 orphan을 정리한다. write 오류 뒤 같은 payload가 읽히면 이미 commit된 것으로 수용한다. read-back도 실패하면 양쪽 파일을 남기며 현재 화면은 이전 결과를 유지할 수 있다. 재시작은 실제 journal을 따른다. 이 모호한 경우 기존 출력의 gallery 상태 쓰기는 URI/name 대조로 막는다.
- JSON에는 상대 파일명·bytes/hash·치수·orientation/mirror·import metadata·마지막 적용 CameraSettings·최초 capture 날짜/seed/flash/exposure를 기록한다. schema/필터 ID/버전·0~1 수치·날짜·파일명·hash·크기를 검증하고 renderer/engine/look 및 seed manifest SHA/Skia backend fingerprint가 다르면 대체 렌더하지 않는다. 픽셀·Base64·원본 URI·GPU 객체를 저장하거나 JS로 전달하지 않는다.
- 시작은 작업 cache만 지운 뒤 journal을 확인한다. 사용자 이어서 선택 후 양쪽 파일 SHA/size를 검증하고 새 작업 cache로 복사한다. 비교 축소본은 요청 시 재생성한다. restore 실패 시 부분 작업 사본만 정리하고 보관본은 유지한다. 첫 결과/편집의 checkpoint가 시작된 뒤 background가 되어도 commit된 결과를 일관되게 수용하며, 그 이전 렌더 중단은 후보를 버린다. controller.close는 작업 사본만 지우고 명시 discard만 journal 삭제→보관 파일 정리를 한다.
- 갤러리 호출 **전** saving-gallery를 journal에 남긴다. 복구된 saving-gallery 및 native 저장 실패는 save-uncertain으로 열고 편집/재저장을 차단한다. 사용자 확인을 journal에 쓴 뒤 saved 또는 file-ready로 전환하며 자동 save는 없다. 실제 저장 성공 후 saved journal만 실패하면 현재 UI는 saved를 유지하고 재실행 시 다시 확인할 수 있음을 알린다. 저장 준비 중 controller가 닫히면 새 gallery 호출을 시작하지 않는다. 저장 권한 거부도 native save 함수의 실패이므로 보수적으로 사용자 확인을 거친다.
- TTL은 마지막 checkpoint/저장 상태 기록부터24시간. 다음 시작에 유효하고 만료된 row를 삭제한 뒤 관리 JPEG만 정리한다. unknown version/손상 JSON/DB 읽기 실패에서는 자동 정리하지 않는다. 사용자가 명시 삭제하면 지원 DB schema 내 row와 관리 JPEG를 지울 수 있다. DB 불능/future schema는 보존하고 시작을 막는다. 청소 오류는 경로 없는 경고로 남기고 다음 기회에 재시도한다.

네이티브 copy/hash/backup 제외·실제 DB durability·앱 강제종료·공간 부족·큰 파일 IO 지연은 NOT_RUN. 프로세스 종료 복구 설계이며 전원 손실·하드웨어 손상까지 검증한 내구성 보장이 아니다. 현재 모듈 API가 없는 이전 개발 앱은 준비 안내를 표시하므로 **새 native 코드를 포함한 재빌드**가 다음 기기 확인에 필요하다.

## 2026-10-31 공유 상태와 파일 수명

허용 후보 `expo-sharing@55.0.25`를 exact 설치했다. Expo55.0.32 bundledNativeModules/SDK55 권장 버전과 npm metadata를 확인했고 MIT·unpacked263,269바이트(앱 용량 실측 아님), Expo/React/RN peer `*`다. config-plugins/config-types/plist 의존성은 기존 lock을 재사용하며 새 lock entry는 expo-sharing 하나다. install scripts/Pod/prebuild/build는 실행하지 않았다. 추가 runtime 권한, 사진 읽기 권한, incoming share extension·App Group·deep link·plugin 설정을 넣지 않았다. Android native package의 FileProvider는 exported=false와 URI 읽기 grant를 사용한다. [S50](REFERENCES.md#s50-결과-사진의-시스템-공유--2026-10-31).

- `CaptureController.share(SharePort)`는 단일 busy를 공유하고 `sharing/shareError`만 갱신한다. gallery phase·message·output·settings·original·imported는 유지한다. `saved`에서도 허용하고 공유 때문에 save를 호출하지 않는다. 취소/완료의 void 응답을 전달 성공으로 해석하지 않는다. 실패 경로에는 native 오류/파일 URI를 노출하지 않는다.
- `canPresent` 콜백은 controller close/epoch 변경 뒤 늦게 준비된 공유창을 열지 못하게 한다. 공유로 인한 background는 촬영 interrupt로 다루지 않는다. 출력이 있으므로 카메라는 계속 비활성이며, native promise 종료 전 edit/save/discard/중복 share가 겹치지 않는다. close는 대기 작업이 끝난 뒤 source/output/comparison만 정리한다.
- iOS는 설치 RN0.83.10 `Share.share({url})`를 사용한다. RCTActionSheetManager는 activityError를 실패 콜백으로 전달한다. 설치 Expo55 SharingModule은 이 오류 인자를 버리므로 iOS의 기본 API를 재사용했다. 이 비교는 소스 관측이며 실기기에서 오류를 재현했다는 뜻이 아니다. Android의 RN Share는 파일 URL 계약이 없어 `expo-sharing`의 FileProvider/JPEG MIME 경로를 사용한다. native 모듈은 사용자 요청 때 동적으로 import하며 누락/미지원 오류는 카메라 시작을 막지 않는다.
- `sharedPhotos.ts`가 cache/yeoun-shares/share-시각-UUID/yeoun.jpg로 파일을 복사한다. bytes·존재를 확인하며 재인코딩/픽셀 배열/base64를 사용하지 않는다. 원래 export를 덮거나 옮기지 않고 매번 새 URI를 만든다. 부분 copy 실패는 native 전달 전 해당 새 디렉터리만 삭제한다.
- retained-at의 작은 시각 기록을 준비 시 쓰고 native 응답(성공/취소/오류 모두) 뒤 갱신한다. 활성 사본은 process-local Set으로 정리에서 제외한다. 정상 응답 뒤24시간이 지난 사본만 **다음 앱 시작 또는 공유 준비 때** 정리하며, 공유창이 닫히자마자 지우지 않는다. 프로세스가 종료돼 응답이 없으면 최초 준비 시각이 기준이다. 기존 yeoun-m0 세션 삭제는 이 별도 root에 닿지 않는다.
- 알 수 없는 디렉터리/잘못된 보관 기록은 보존한다. 정리 실패는 경로 없는 경고만 남기며 공유나 카메라 시작을 막지 않는다. 응답 뒤 기록 갱신 실패는 현재 프로세스에서 사본을 계속 보호한다. 다음 프로세스에서는 마지막 정상 기록을 기준으로 정리할 수 있다. cache는 OS가 공간 부족 때 지울 수 있으므로24시간 보존·외부 앱의 늦은 읽기를 절대 보장하지 않는다. 재시도 시 현재 결과에서 새 사본을 만든다.

네이티브 callback·공유 대상의 취소/오류·장시간 background·Android activity 재생성·디스크 부족·큰 파일 copy 지연·실제 URI grant/읽기는 NOT_RUN이다. 앱 종료 후 초안 복구, 전송 성공 추적, 외부 앱 자동 선택은 구현하지 않는다.

## 2026-10-31 사진 가져오기와 디코딩 제한

허용 후보 `expo-image-picker@55.0.24`를 exact 추가하고 transitive `expo-image-loader@55.0.1`을 lockfile로 고정했다. Expo55.0.32 bundledNativeModules/SDK55 공식 자료·설치 타입과 소스를 확인했다. 두 패키지는 MIT이며 ImagePicker npm unpacked533,790바이트는 앱 용량 실측이 아니다. `--ignore-scripts --no-audit --no-fund`로 설치해 Pod/prebuild/build를 실행하지 않았다. app plugin은 photosPermission/microphonePermission false, cameraPermission은 기존 카메라 목적 문구를 유지한다. CAMERA를 차단하는 false 설정은 사용하지 않고 기존 Android 읽기/위치/오디오 차단 목록을 유지한다. [S49](REFERENCES.md#s49-시스템-사진-선택과-디코딩-제한--2026-10-31).

`src/platform/media/importPhoto.ts`는 images 단일 선택, quality1, 편집/EXIF/base64 비활성, iOS Current 표현을 요청한다. 카메라의 실제 onStopped를 CameraPauseGate로 기다리고 선택기 복귀의 active 상태를 기다린 뒤 디코딩한다. native 모듈 조회와 picker import는 요청 시 실패 경계 안에서 수행하며 구 개발 앱의 모듈 누락이 카메라 시작을 막지 않는다. Android activity 파괴 뒤 남은 picker 결과는 새 선택 전에 소유한 cache 사본만 정리하며 자동 편집 복원으로 취급하지 않는다.

기존 NitroImage에는 decode 단계 크기 제한 API가 없어 `modules/yeoun-photo-import`의 로컬 Expo 모듈을 추가했다. autolinking 기본 `./modules` 탐색을 사용한다. 루트 CNG 생성물만 무시하도록 `.gitignore`의 /ios/·/android/를 고정해 로컬 모듈 소스를 추적한다. 이 경로는 생성된 Xcode/Gradle 프로젝트의 직접 수정이 아니다.

- JS/native 경계에는 캐시 file URI와 width/height/resized/flattened만 전달한다. 디코더·bitmap/context는 Expo AsyncFunction 큐 안에서 소유하고 iOS autoreleasepool, Android finally recycle로 해제한다. 프레임 픽셀을 React state·JSON·base64에 넣지 않는다.
- 입력은 앱 cache 파일, 출력은 cache/yeoun-m0의 source.jpg로 한정한다. 디코딩 전 파일100MiB·2억 화소·변당10만px 제한을 검사하고 최대1,200만 화소·긴 변4,096px 이내로 디코딩한다. iOS는 ImageIO thumbnail+EXIF transform, Android API28+는 ImageDecoder의 header/targetSize/sRGB, API24~27은 bounds/inSampleSize와 ExifInterface의 수평 반전 후 회전을 사용한다. 구 Android는 power-of-two sampling 때문에 결과가 더 작을 수 있다.
- JPEG/PNG·지원 HEIC/HEIF를 정방향 sRGB/8bit JPEG로 만든다. API24~27은 JPEG/PNG만 처리한다. 투명 부분은 흰색 합성, source EXIF/GPS/원래 촬영일은 새 파일에 복사하지 않는다. HDR·Live Photo 움직임 보존을 주장하지 않는다. PNG의 animated 검출은 iOS/ImageDecoder에서 거부하며 구 Android decoder의 동작은 수동 확인 대상이다.
- 반환 치수/플래그/파일 존재·bytes를 adapter에서 확인한다. 출력 실패는 부분 파일을 지우고 선택·포맷·크기 오류는 파일 경로 없는 안내로 바꾼다. picker URI 삭제는 현재 cache의 ImagePicker 바로 아래 파일 또는 SDK55 iOS UUID 파일명으로 한정하고 provider/앨범 URI를 지우지 않는다.
- CaptureController의 picking/importing 단계도 단일 busy/epoch로 관리한다. 설정은 시작 시 동결하되 dateStamp false·노출 없음·flash off로 만들고 날짜/입자 seed는 준비 시 고정한다. 늦은 선택·준비·렌더 결과는 close/interrupt 시 정리한다. source 재렌더/재시도·원본 비교·저장/버리기는 기존 파일 소유권을 재사용한다.
- Draft.imported가 있으면 export/비교 모두 full framing, 일반 카메라는 기존 4:3 crop이다. 비교 표시만 긴 변1,600px로 줄이며 저장은 준비된 source 크기를 사용한다. 필터 정의·공통 shader·LUT 버전은 바꾸지 않는다.

**제약/미검증:** SDK55 iOS picker의 정상 Current/quality1 경로는 파일 복사지만 그 경로 실패 시 UIImage fallback이 있어 전체 선택 과정의 메모리 상한을 보장하지 않는다. 네이티브 디코더 지원·EXIF8방향·P3/HDR 변환·PNG·큰 파일·반복 메모리는 기기 확인 전이다. source는 세션 캐시여서 프로세스 종료 후 복구하지 않는다. SQLite·ImagePicker·로컬 모듈을 포함한 개발 앱 재빌드가 필요하며 테스트/빌드/기기 실행은 NOT_RUN이다.

## 2026-10-30 즐겨찾기 영구 저장

명세 허용 목록의 `expo-sqlite@55.0.20`을 exact 설치했다. Expo55.0.32의 bundledNativeModules와 공식 SDK55 문서 권장 범위가~55.0.20이고 peer는 Expo/React/RN `*`이다. MIT, npm unpacked78,017,151바이트이며 이는 앱 용량 증가 실측이 아니다. transitive await-lock2.2.2도 lockfile에 고정된다. lifecycle script/Pod install/prebuild/JS·native build는 실행하지 않았다. 새 모듈을 포함한 iOS/Android 개발 빌드가 이후 기기 확인의 선행 조건이다. [S48](REFERENCES.md#s48-즐겨찾기와-expo-sqlite--2026-10-30).

`src/storage/favoritesRepository.ts`는 앱 전용 기본 DB 경로의 `yeoun.db`를 비동기로 연다. 임시 촬영 cache 삭제와 분리한다. 앱 수명 동안 연결 하나를 공유하며 초기화 실패 때 닫고 다음 요청에서 다시 연다. native 모듈 import도 비동기 실패 경계 안에 둔다. DB 로딩 실패가 카메라 화면 자체를 막지 않는다. 추가 시스템 권한·서버·사진 저장 없음.

schema1은 이번에 필요한 favorite_filters(filter_id PK, sort_order, created_at)만 생성한다. `PRAGMA user_version`0→1과 CREATE는 exclusive transaction으로 함께 처리하고,1은 유지, 알 수 없는 버전은 변경 없이 오류를 반환한다. WAL 모드를 사용하고 사용자 값은 runAsync의 바인딩 인자로만 전달한다. 등록은 기존 ID에 대한 중복 없는 insert, 해제는 해당 ID delete, 결과 읽기는 같은 transaction에서 진행한다. commit 완료 전 성공을 반환하지 않는다. 미래/제거된 카탈로그 ID는 화면에서 숨기되 DB에서 지우지 않는다.

`FavoritesStore`는 마지막 확인 ID 목록과 loading/ready/saving/error만 보관한다. 로딩/저장 중 요청은 중복 실행하지 않는다. 저장 실패/결과 불명확 상태는 목록을 되돌려 확정하지 않고 마지막 확인 목록을 유지하며 재조회 전 추가 변경을 막는다. 사진·픽셀·CameraSettings나 노출은 저장/복원하지 않는다. 필터 즐겨찾기는 최신 카탈로그 ID를 사용하고 향후 레시피의 버전 고정과 구분한다.

Context는 저장소 인스턴스만 공유하고 useSyncExternalStore 구독은 필터 UI에 둔다. 별/목록 변경은 M0CameraScreen의 설정/request key 또는 카메라 세션을 바꾸지 않는다. SQL/기기 수명·실제 재실행 보존 검증은 NOT_RUN이다.

## 2026-10-30 소프트 포커스 계약

`CameraSettings`의 `softness` scalar 0~1을 key·불변 copy·원본 우회·spatial 검증 및 uniform 순서(sharpness 다음)에 포함했다. preview/export가 기존 공통 binder를 사용하므로 재편집도 같은 경로다. 새 패키지/권한/native 코드는 없다. 기존 surface 소유권·thread cache·ArrayBuffer 전달 구조를 유지하며 shader의 8회 추가 LUT sample에 따른 비용은 실기기 확인이 남는다. renderer 0.4.0/spatial 0.3.0과 색감 수치는 엔진 문서·RETRO_LOOK_DIRECTION을 따른다.


## 2026-10-30 재편집 결과 교체 계약

- `CaptureState.outputSettings`는 현재 저장 가능한 output에 대응한다. 원래 촬영 snapshot은 불변으로 남기고 `edit(settings)`마다 검증·복사한 설정을 별도 render snapshot에 넣는다. seed/date/capturedAt/position/exposure는 원래 snapshot을 재사용한다. 렌더 입력은 항상 source JPEG이며 이전 필터 결과를 다시 처리하지 않는다.
- 포트 `render(draft, snapshot, revision?)`에서 0은 기존 `filtered.jpg`, 양의 정수는 `filtered-N.jpg`다. 세션의 증가하는 revision으로 실패/취소 뒤에도 기존 output과 파일명·Image 캐시 URI가 충돌하지 않는다. adapter는 음수/소수/unsafe integer를 파일 접근 전에 거부한다. 고해상도·JPEG 재열기/치수/픽셀 검증은 동일하다.
- 새 파일이 검증되고 epoch가 일치하면 output/settings를 함께 교체한다. 그 뒤 이전 output만 지우며 원본과 비교 파일은 유지한다. 교체 이전 background/close는 늦게 끝난 후보 파일을 지우고 이전 output을 보존한다. 교체 이후 close는 새 output까지 정리한다. 편집은 단일 busy에 포함되어 저장/비교 준비/버리기/중복 적용과 겹치지 않는다.
- 편집 실패는 별도 editError로 남겨 기존 저장 오류 상태도 보존한다. 성공하면 file-ready로 바꾸고 이전 저장 오류를 지운다. 같은 설정은 재렌더하지 않고 저장 완료 상태에서는 edit를 거부한다.
- 화면의 미적용 조절값은 `ResultFilterEditor` 로컬 상태다. 저장 버튼은 편집 화면을 닫은 뒤 사용할 수 있고 controller의 마지막 승인된 output을 저장한다. 카메라 설정은 건드리지 않는다. 원본 비교 가능 여부도 최초 촬영 설정 대신 현재 outputSettings로 판단한다.
- 기존 RN/Skia/FileSystem API만 재사용하며 새 패키지/권한/native 변경은 없다. 동기 고해상도 렌더 비용과 실제 디스크/이미지 교체/메모리는 NOT_RUN이다. 새 렌더가 성공하기 전에는 source·기존 output·후보 output이 함께 존재할 수 있다.

## 2026-10-30 결과 원본 비교 소유권

- `CaptureController.prepareOriginal()`은 사용자가 요청한 때만 `renderOriginal` 포트를 호출하고 성공 파일을 세션 동안 재사용한다. 기존 source와 filtered output에 `comparison-original.jpg` 하나를 추가로 소유한다. 원본/강도 0은 준비하지 않는다.
- 비교는 기존 `neutralizeOrientation → centerCrop43 → orientationTransform` 경로를 공유한다. 원본 표시용 surface만 긴 변 최대 1600px로 제한하고 Linear sampling으로 축소한다. `exportPhoto`의 고해상도 출력/실패 정책은 유지한다. 모두 동일한 JPEG 파일 재열기·치수·픽셀 디코드 확인 뒤 URI를 공개한다.
- 준비 작업도 기존 단일 busy/epoch에 포함한다. 준비 중 저장·버리기·중복 요청은 막는다. background는 epoch를 무효화하여 늦게 끝난 비교 파일만 지우고 기존 source/filtered/saved 상태는 유지한다. close는 진행 중 작업 종료 후 전체 임시 파일을 정리한다. discard 자체도 busy로 보호한다.
- React에는 URI/치수/상태만 넘긴다. 새 비교 Image의 onLoad 성공 후에만 전환을 허용하며 onError는 필터 결과를 유지하고 다시 열기 버튼을 제공한다. 준비 오류는 저장 오류와 별도로 표시한다. held/pinned는 background·저장·복귀에서 해제한다.
- 비교 중 저장도 controller가 소유한 filtered output만 사용한다. 저장 성공/실패가 비교 파일이나 촬영 snapshot을 교체하지 않는다. 비교 파일은 갤러리에 저장하지 않는다.
- surface를 줄여도 source JPEG 전체 디코드와 RN JS runtime의 동기 GPU/readback/encoding 비용은 남는다. 실제 지연·메모리·색 공간·전/후면 방향 검증은 NOT_RUN이다. 패키지/native/권한 변경 없음.

## 2026-10-29 레트로 확장 구현

- 새 패키지/native 소스/권한 없이 설치 Skia 2.4.19 RuntimeEffect를 확장한다. `CameraSettings`에 비네팅·붉은 번짐·선명도·디지털 노이즈·빛샘·먼지(각 0~1)와 날짜(boolean)를 필수로 추가하고 모든 필드를 요청 key와 불변 촬영 snapshot에 포함한다.
- `CaptureController`는 비동기 capture 전에 현지 날짜 `stampDate`와 ISO `capturedAt`을 같은 Date에서 고정한다. 재렌더는 이 snapshot을 재사용한다. 날짜 미리보기는 날짜 옵션이 켜진 동안 60초 간격/앱 active 복귀에 갱신하며 최대 60초의 자정 표시 지연이 있을 수 있다. 저장 날짜는 실제 촬영 시점이므로 이 지연과 무관하다.
- 미리보기와 export 모두 `hasSpatialEffects`를 사용하므로 입자/Bloom이 0이어도 새 효과가 있으면 공통 shader를 바인딩한다. 새 전체 크기 surface는 없다. 선명도는 켰을 때 LUT 추가 4회 sample이 필요하고 붉은 번짐은 bounded blur를 사용하므로 실제 프레임 비용 측정이 필요하다.
- 새 seed는 13종이며 runtime bundle은 7종+identity다. manifest 수 검사는 고정 4개 대신 pinned expected map과 같은 개수/ID/version인지 확인한다. 임의 경로/URL, hash/PNG 형식 검사 우회는 허용하지 않는다. 기존 seed hash 디렉터리는 보존한다.
- 렌더 버전이 0.3.0으로 바뀌었으므로 이전 버전 설정은 암묵적으로 해석하지 않는다. 레시피/영속 설정은 아직 구현 전이다. 현재 세션을 완전히 다시 열어 새 설정을 사용하는 것이 전제다.

## 1. 선택한 구조

React Native와 TypeScript로 UI와 도메인을 구현한다. Expo Development Build를 사용하고, 카메라와 GPU 처리는 네이티브 라이브러리 adapter로 분리한다. MVP의 서버, 로그인, API 키와 외부 DB는 없다.

Development Build는 네이티브 라이브러리를 포함하는 앱 빌드를 위한 환경이다. 이 프로젝트의 전체 기능을 Expo Go나 웹 브라우저에서 실행할 수 있다고 가정하지 않는다. 로컬 iOS 빌드는 macOS와 Xcode 환경이 필요하며, Android 빌드는 해당 SDK/NDK와 빌드 도구가 필요하다. 참고: [S01, S06, S10](REFERENCES.md).

## 2. 의존성 허용 목록

기존 프로젝트의 라이브러리와 구조가 있으면 먼저 재사용 가능성을 확인한다. 아래 목록은 필요가 확인되면 해당 단계에서 설치할 수 있는 후보이며 전부 한꺼번에 설치하라는 뜻이 아니다.

| 영역 | 허용 후보 | 비고 |
|---|---|---|
| 앱 | expo, react, react-native, typescript | 선택한 Expo SDK의 호환 조합 |
| 개발 빌드 | expo-dev-client | Expo Go를 대체할 개발 앱 |
| 네이티브 설정 | expo-build-properties | 실제 min SDK, NDK 등의 설정이 필요한 경우 |
| 카메라 | react-native-vision-camera | 현행 v5 계열 문서 기준 검토 |
| 카메라 네이티브 기반 | react-native-nitro-modules, react-native-nitro-image | VisionCamera 설치 안내의 의존성 |
| 실시간 연결 | react-native-vision-camera-skia, react-native-vision-camera-worklets | 실제 camera core와 호환되는 버전 |
| GPU | @shopify/react-native-skia 또는 react-native-skia | 둘 중 검증된 하나만 |
| worklet과 UI | react-native-worklets, react-native-reanimated | 실제 peer dependency와 Expo 조합 확인 |
| 파일과 앨범 | expo-file-system, expo-media-library | 설치 SDK의 API 사용 |
| 번들 자산·무결성 | expo-asset, expo-crypto | 2026-10-28 사용자 승인. LUT 로컬 파일과 SHA-256 용도 |
| 가져오기와 공유 | expo-image-picker, expo-sharing | 시스템 UI 사용 |
| 로컬 DB | expo-sqlite | 레시피, 설정, 최소 작업 저널 |
| 안전 영역 | react-native-safe-area-context | 기기별 inset |
| 화면 전환 | @react-navigation/native, @react-navigation/native-stack, react-native-screens | 새 프로젝트 기본 후보. 기존 navigation 우선 |
| 슬라이더 | @react-native-community/slider | 검증된 기본 접근성 조작 |
| 제스처 | react-native-gesture-handler | 기본 컴포넌트로 해결되지 않는 경우에만 |
| 햅틱 | expo-haptics | 2026-12-14 사용자 승인. 필터 변경·초점·셔터의 촉각 피드백. Android `VIBRATE` 일반 권한 |
| 테스트 | jest, jest-expo, @types/jest, @testing-library/react-native | Expo/RN 버전 호환 확인 |
| 검사 | eslint, eslint-config-expo, ajv, ajv-formats | lint와 JSON Schema 검사 |
| LUT 제작 | pngjs, @types/pngjs | 개발 도구 전용 PNG 생성 |

단순 UI 상태는 reducer와 Context, 렌더링 파라미터는 worklet에서 읽을 수 있는 공유값을 우선 사용한다. Zustand, Redux, TanStack Query, Supabase, Firebase를 이유 없이 추가하지 않는다. 허용 목록 밖의 의존성은 필요성, 대안, 라이선스, 네이티브 영향과 용량을 설명하고 승인받는다.

카메라 기반 의존성은 [S01], Skia 통합은 [S02, S03], Expo 저장 관련 기능은 [S11~S15](REFERENCES.md)를 참고한다.

## 3. M0에서 해결할 버전 선택

### 2026-10-27에 확인한 사실

VisionCamera의 Skia 통합 문서와 저장소 `package.json`에는 `@shopify/react-native-skia` 참조가 남아 있다. Skia migration 문서에는 패키지명 전환, v3의 native buffer API 변경, 두 패키지를 함께 설치하면 안 된다는 안내가 있다. 저장소 main 상태는 특정 npm 릴리스가 검증되었다는 증거가 아니다. 참고: [S02, S03, S07](REFERENCES.md).

따라서 '각 패키지 최신 버전'을 일괄 설치하지 않는다. 현행 VisionCamera 통합이 요구하는 Skia v2 호환 계열을 첫 후보로 확인하되, 패키지명과 peer dependency는 실제 배포 메타데이터를 기준으로 정한다. 문서만 보고 v2가 항상 같은 패키지명이라고 가정하지 않는다.

### 실행 순서

2026-10-28 예외 고정: Expo SDK 55 권장 Skia 2.4.18에는 native 이미지 `dispose()`가 no-op인 버그가 있고 iPhone 미리보기에서 메모리 한도 종료를 확인했다. 같은 패키지의 최소 수정 버전 **2.4.19**를 exact 설치한다. peer 범위는 현재 React/RN/Reanimated와 호환되며 iOS 개발 빌드·사용자 미리보기 확인을 진행했다. Android 및 전체 회귀 검사는 미실행이다. 자동 버전 정렬로 2.4.18로 되돌리지 않는다. [S29](REFERENCES.md#s29).

1. 기존 `package.json`, lockfile, Node/npm, OS, Xcode/Android 환경을 기록한다.
2. Expo SDK가 요구하는 React/RN 버전을 정한다. 최신 SDK와 기존 카메라 통합이 충돌하면 검증 가능한 조합을 비교한다.
3. 설치할 정확한 후보 버전에 대해 `version`, `peerDependencies`, `engines`, 릴리스 노트를 확인한다.
4. Skia 이름, import 경로, 바인딩된 native buffer API, Worklets 플러그인을 확인한다.
5. peer dependency 교집합을 만족하는 버전을 선택하고 lockfile을 생성한다.
6. 양 플랫폼 네이티브 빌드와 기본 카메라, GPU import, 사진 export를 검증한다.
7. `PROGRESS.md`의 호환성 표를 실제 결과로 채운다. SDK 업그레이드 시 M0 검사를 다시 수행한다.

읽기 전용 조사 명령 예시:

```bash
node --version
npm --version
npm view expo version engines --json
npm view react-native-vision-camera version peerDependencies engines --json
npm view react-native-vision-camera-skia version peerDependencies --json
npm view react-native-vision-camera-worklets version peerDependencies --json
npm view @shopify/react-native-skia version peerDependencies --json
npm view react-native-skia version peerDependencies --json
npm view react-native-reanimated version peerDependencies --json
npm view react-native-worklets version peerDependencies --json
```

후보를 선택한 뒤에는 `npm view package@정확한버전 ...`으로 다시 확인한다. 두 Skia 메타데이터를 조회하는 것과 두 패키지를 함께 설치하는 것은 다르다. `--force`, `--legacy-peer-deps`로 충돌을 숨기지 않는다.

프로젝트 생성은 기존 파일을 보존하는 임시 형제 폴더 scaffold 또는 확인된 수동 구성을 사용한다. root 문서를 삭제하지 않는다. Expo에 맞는 모듈은 `npx expo install`로 설치하고 결과를 확인한다. 선택된 SDK의 Reanimated/Worklets 설정을 따르며 이미 preset이 구성한 Babel 플러그인을 중복 추가하지 않는다.

`react-native-worklets-core`를 옛 VisionCamera 예제 때문에 추가하지 않는다. v4 `useFrameProcessor` 예제와 v5 `useFrameOutput` 경로를 섞지 않는다. 참고: [S19](REFERENCES.md).

네이티브 실행 명령 예시:

```bash
npx expo install --check
npx expo-doctor
npx expo run:android --device
# macOS 및 iOS 개발 환경에서만:
npx expo run:ios --device
```

명령은 실제 환경에 맞춰 수행한다. 문서 제공 시점에 실행한 기록은 아니다. 생성된 네이티브 폴더 관리 정책을 기록하고 `prebuild --clean`을 무단 실행하지 않는다. EAS, 개발자 계정, 서명과 스토어 업로드는 별도 승인 범위다.

## 4. 프로젝트 구조

```text
AGENTS.md
CODEX_START.md
docs/
spec/
src/
  app/                    # 앱 진입, navigation, provider
  screens/                # Camera, Review, MyLooks, Settings
  components/             # 조절 UI, 필터 목록, 상태 안내
  domain/
    filters/              # 데이터 검증, 버전 참조, 가이드 추천
    recipes/              # 레시피 규칙, migration
    capture/              # snapshot, 작업 상태 머신, 오류 분류
  rendering/
    reference/            # CPU 색상 reference와 LUT 생성 논리
    shaders/              # 공통 LUT, grain, bloom
    adapters/             # Skia context와 native image 연결
  platform/
    camera/               # VisionCamera adapter
    media/                # picker, gallery, sharing
    files/                # 임시 파일, 경로, 수명 관리
  storage/                # SQLite repository와 migration
  theme/                  # 색, 간격, 폰트, 접근성 토큰
assets/
  luts/
  filter-previews/
scripts/
  generate-luts.mjs
  validate-filter-assets.mjs
tests/
  unit/
  integration/
  fixtures/               # 공개 가능한 합성 fixture만
```

모든 파일을 빈껍데기로 먼저 만들지 않는다. 구현 단계에서 필요한 경로만 만든다. 앱의 핵심 타입은 외부 라이브러리 타입과 직접 결합하지 않고 adapter 경계에서 변환한다.

## 5. 실행 경로와 소유권

```text
React UI
   -> 작은 설정 snapshot / 공유 파라미터
Camera adapter
   -> native Frame -> GPU import -> 공통 효과 -> preview surface
Capture controller
   -> native Photo -> 앱 소유 원본 초안
   -> 공통 효과 -> offscreen 결과 -> JPEG 파일
   -> gallery adapter 또는 share adapter
SQLite
   -> 레시피, 설정, 임시 작업 저널만 저장
```

### GPU와 스레드 규칙

프레임마다 shader compile, LUT decode, Paint 재생성, Base64 변환, JS 배열 복사, React setState를 하지 않는다. LUT와 pipeline은 재사용하고 프레임 자원은 사용이 끝난 시점에 해당 API 계약대로 해제한다.

Skia v2의 GPU context 소유권을 무시하고 한 worklet runtime의 texture를 다른 runtime으로 전달하지 않는다. `async`를 붙이는 것만으로 GPU 작업이 안전한 background 처리가 되는 것은 아니다. 참고: [S07](REFERENCES.md).

M0 산출물에는 다음 소유권 표를 실제 구현 기준으로 작성한다.

| 자원 | 생성 위치 | 소비 위치 | 해제 시점 |
|---|---|---|---|
| Camera Frame | 카메라 runtime | 같은 프레임 render callback | 필요한 native 사용이 끝난 후 |
| imported texture | 카메라/Skia adapter | 소유 context | 라이브러리의 borrowed/owned 계약 확인 후 |
| captured Photo | capture output | 변환 또는 원본 보관 경로 | 데이터 복사/변환 완료 후 |
| offscreen surface | export renderer | 동일 context | 인코딩/readback 완료 후 |
| LUT texture | renderer 초기화 | 호환 context | renderer 해제 또는 버전 교체 시 |

`try/finally`는 필요하지만 비동기 소비보다 먼저 dispose하는 오류를 막아야 한다. 라이브러리별 borrowed 객체에 중복 dispose하지 않는다. 큰 Photo/Frame 자원의 명시적 수명 관리는 공식 문서에서도 다룬다. 참고: [S05, S19](REFERENCES.md).

### M1 LUT adapter의 현재 범위

2026-10-27 `createSkiaLutPipeline`을 RN JS runtime에서 사용하는 독립 adapter로 작성했다. API와 수명 계약은 [필터 엔진 §6](02_FILTER_ENGINE.md#6-lut-파일과-gpu-sampling-계약)을 따른다. 실제 GPU/기기 실행은 NOT_RUN이며 기존 M0 Matrix preview/export는 유지한다.

| 자원 | 소유자 | 해제 시점 |
|---|---|---|
| LUT Alpha_8 upload 버퍼 | 생성 함수의 JS 지역 값 | `Data.fromBytes` 복사 후 GC 가능 |
| compiled effect, SkData, LUT image/child shader | pipeline | 미해제 binding 정리 후 의존성 역순 |
| source shader | 호출자, adapter는 borrowed | 관련 draw와 binding 사용 종료 후 호출자가 해제 |
| root shader | binding, pipeline도 추적 | draw/flush 완료 후 binding 또는 pipeline 해제 |
| 합성 비교 surface/paint/readback image | `measureLutSkia` | 동기 readback 후 finally에서 모두 해제 시도 |

native 객체를 다른 runtime/context로 넘기는 API는 제공하지 않는다. LUT 디코드·효과 컴파일·plane 생성은 프레임 루프 밖에서 수행해야 한다. 현재 `bindSource`는 root shader를 새로 만들므로 카메라 연결 전에 소유권과 프레임 비용을 따로 검증해야 한다. Node PNG 디코더를 모바일 코드에 import하지 않는다. 2026-10-28 checksum 확인과 raw atlas 공급을 담당하는 앱 로더 코드를 작성했으며 실행은 NOT_RUN이다.

Skia 2.4.18 `ImageInfo`에는 colorSpace 지정 필드가 없고 `makeRawShader`도 JS로 노출되지 않는다. Alpha_8 경로는 LUT 데이터용 우회 방식이며 원본 카메라·사진의 SDR sRGB 정규화 구현을 대신하지 않는다. shader 작업에는 패키지/native bridge 변경이 없었다. 설치 타입/브리지와 공식 근거는 [S26](REFERENCES.md#s26)을 참조한다.

### 앱용 LUT 로더와 의존성

사용자가 2026-10-28 `expo-asset@55.0.20`, `expo-crypto@55.0.19` 추가를 승인했고 exact 의존성으로 설치했다. Asset은 기존 Expo 간접 의존성을 직접 선언했으며 Crypto는 신규 native 모듈이다. SDK 55의 `bundledNativeModules.json`과 공식 문서 권장 범위를 확인했다. 두 패키지는 MIT이고 npm 압축 해제 크기는 각각 242,176 / 323,919바이트다. 이는 앱 바이너리 증가량의 측정값이 아니다. 기존 파일 API는 SHA-256을 제공하지 않으므로 Expo Crypto의 binary digest를 사용한다. 별도 SHA-256 구현이나 Node crypto polyfill은 추가하지 않는다.

Crypto를 포함하는 개발 앱 재빌드가 필요하며 이번에는 prebuild/pod install/빌드를 실행하지 않았다. `.lut`용 Metro 설정만 추가했고 사용자 사진, 추가 권한, 서버나 유료 서비스는 없다. 개발 중에는 Metro가 번들 자산을 공급할 수 있지만 원격 LUT 선택 URL을 받는 기능은 제공하지 않는다. 실제 릴리스의 오프라인 자산 포함과 캐시 동작은 별도로 검증한다.

로더의 CPU 캐시는 최대 4 atlas(각 176,400바이트)이며 caller 복사본과 임시 PNG/디코드 버퍼는 별도다. 생성된 Skia pipeline은 캐시에 넣지 않고 소비 runtime의 호출자가 소유한다. 정적 등록 파일과 `.lut` 복사본은 아직 앱 진입점에 연결하지 않았다. 자세한 API/실패 처리/소유권은 [필터 엔진 §6](02_FILTER_ENGINE.md#6-lut-파일과-gpu-sampling-계약), 설치 근거는 [S27](REFERENCES.md#s27)을 따른다.

## 6. 카메라 설정

후면의 일반 광각 카메라를 기본 후보로 선택한다. 단순 전후면 전환을 먼저 완성하고 멀티 카메라, 자동 렌즈 전환, 고배율 줌을 추가하지 않는다.

전후면 전환은 같은 `CameraPreview`/`SkiaCamera`와 photo output을 유지한 채 `device`만 바꾼다. `device.id`를 React key로 사용해 세션을 매번 재생성하지 않는다. VisionCamera 5.2.3의 unmount는 비동기 stop/configure([])를 요청하며, 이전 세션이 Hermes GC에서 해제되기 전에 같은 output이 새 세션으로 옮겨가면 iOS detach assertion이 발생할 수 있다. 입력 변경 때 geometry/프레임 epoch를 무효화하고 새 onConfigured 및 해당 device의 controller/첫 프레임을 확인한 뒤 촬영·전환을 허용한다. 전환 버튼은 React 렌더 전 중복 입력도 차단하며, 오류/기기 없음에서는 다른 카메라 선택을 허용한다. 근거와 한계: [S54](REFERENCES.md#s54-전후면-전환과-세션-수명--2026-11-10).

미리보기는 30FPS, 긴 변 약 1280px 수준을 첫 성능 후보로 한다. 촬영은 지원 범위 안에서 4:3, 약 1200만 픽셀을 목표로 하고 실제 선택된 해상도를 기록한다. 센서가 지원하지 않는 크기를 강제하거나 프리뷰를 확대해 고해상도라고 부르지 않는다.

픽셀 포맷은 native buffer import가 검증되면 `native`, 그렇지 않으면 `yuv`를 우선 비교한다. 실제 협상된 pixel format을 확인하고 처리 불가능한 RAW/private 포맷은 명시적으로 거부한다. 플랫폼마다 확인 없이 `rgb`나 `yuv`를 절대 최적이라고 단정하지 않는다. 참고: [S19, S20](REFERENCES.md).

화면이 활성 상태이고 앱이 foreground이며 필요한 권한과 장치가 있을 때만 카메라를 활성화한다. 다른 화면, picker, 시스템 공유와 앱 background에서는 장치 자원을 적절히 중지한다. 돌아오면 권한과 세션을 다시 확인한다. 참고: [S21](REFERENCES.md).

탭 좌표는 preview 크기, letterbox/crop, 방향과 mirror를 역변환한 뒤 초점 좌표로 전달한다. 노출 보정은 기기 범위를 읽어 clamp한다. 플래시가 켜지면 실제 촬영 시 조명이 달라져 live preview와 달라질 수 있음을 검수 기준에 남긴다.

## 7. 방향, crop, mirror

모든 입력에서 '픽셀 방향'과 'EXIF 방향 태그'를 먼저 읽고 어디서 적용됐는지 기록한다. EXIF 1~8 회전/반전 조합을 테스트한다. 이미 회전한 이미지를 EXIF 기준으로 다시 회전하지 않는다.

UI는 세로지만 촬영은 장치 방향을 사용한다. VisionCamera는 interface orientation과 device orientation을 구분한다. 참고: [S22](REFERENCES.md).

셀카 프리뷰는 미러를 적용한다. 기본 저장도 사용자 프리뷰와 같은 방향이며 설정에서 바꿀 수 있다. 후면과 가져온 사진은 자동 미러하지 않는다. 촬영 시점의 선택을 snapshot에 고정한다.

처리 순서는 방향 정규화 -> 필요 시 horizontal mirror -> 정규화된 공간에서 crop -> 필터다. GPU에서 좌표 변환만으로 수행해도 같은 의미를 보장한다. 저장은 실제 픽셀을 upright 상태로 인코딩하고 orientation 1을 쓰거나 방향 태그를 생략해 중복 회전을 방지한다.

가져온 사진은 원본 비율을 유지한다. 카메라의 4:3 정책을 기존 사진에 강제로 적용하지 않는다. 투명 PNG는 흰 배경에 합성한 불투명 이미지를 필터 입력으로 사용하며, 미리보기와 JPEG 출력에 같은 정책을 적용한다. 이 경우 투명도가 보존되지 않음을 안내한다.

## 8. 촬영 snapshot과 동시성

촬영 버튼을 누르는 순간 다음 값을 불변 snapshot으로 복사한다.

```ts
type CaptureSnapshot = Readonly<{
  captureId: string;
  capturedAt: string;
  source: 'camera' | 'import';
  render: RenderSettings;
  grainSeed: number;
  cameraPosition?: 'front' | 'back';
  flashMode?: 'off' | 'auto' | 'on'; // 촬영 요청 모드. 실제 발광 여부와 다름
  deviceOrientation: 'portrait' | 'portrait-upside-down' |
    'landscape-left' | 'landscape-right';
  mirrorOutput: boolean;
  normalizedCrop: { x: number; y: number; width: number; height: number };
  sourceExposureBiasEv?: number; // 기록용. export에서 재적용하지 않음
  sourceExposure?: { value: number; unit: 'ev' | 'step' }; // 설치 구현의 실제 단위를 보존한 촬영 기록
  saveUnfilteredCopy: boolean;
}>;
```

이 타입은 앱 내부 계약이다. 특정 라이브러리의 옵션 타입이 아니다. 이미지 metadata와 실제 buffer 크기는 캡처 후 확정된 descriptor로 추가한다.

2026-10-28 현재 카메라 전용 `Snapshot`에는 필수 `flashMode`를 추가했다. `CaptureController.capture`의 생략 기본값은 off이며 허용 모드를 검증한 뒤 불변 snapshot으로 고정한다. UI 선택은 기기 ID에 묶고 `hasFlash`가 false이거나 다른 기기의 선택이면 off를 사용한다. adapter는 설치 VisionCamera 5.2.3의 `capturePhoto({ flashMode, enableShutterSound: true }, {})`에 그대로 전달한다. 앱 차원의 자동 off 재촬영은 없고, render/save 재시도는 기존 원본/출력을 사용한다. 플래시는 필터 RenderSettings/레시피/export 효과가 아니며 격자도 미리보기 View에만 존재한다. iOS native의 supportedFlashModes 조건부 적용 등 실제 발광 보장의 한계는 S33과 기기 확인 항목을 따른다.

고해상도 capture/export 작업은 한 번에 하나만 실행한다. 처리 중 추가 촬영을 무제한 대기열에 넣지 않는다. 필터 조절이나 새 비교 요청에는 request ID를 부여해 오래된 결과가 최신 화면을 덮지 않게 한다.

2026-10-29 초점·노출은 `MeteringSession`에서 별도 직렬 처리한다. 시작/복귀는 native resetFocus와 노출 0 적용을 기다리고, epoch가 바뀐 요청은 완료 UI를 버린다. 재시작 초기화는 이전 요청 뒤에 실행해 늦은 노출 적용이 새 기본값을 덮지 않게 한다. controller는 SkiaCamera ref에서 빌리며 직접 dispose하지 않는다. 새 MeteringPoint만 focus promise 완료/실패 후 해제한다. 프레임 width/height/orientation/mirror만 synchronizable에 보관하고 픽셀·frame은 보관하지 않는다.

초점 좌표는 세로 3:4 view의 center-cover를 되돌린 뒤 Android에서는 실제 frame 방향/미러를 역변환한다. iOS에서는 기존 physical buffer rotation을 유지하며 up/비미러 metadata인 세로 프레임에 한해 전면의 물리 미러를 되돌리고 AVCaptureDevice의 landscape-right 좌표로 옮긴다. 일반 SkiaCamera.focusTo의 단순 view 정규화는 cover crop과 이 iOS 경로를 충분히 표현하지 않아 직접 normalized MeteringPoint를 만든다. 실제 센서/stream crop 차이와 전후면 가장자리 초점은 기기 확인 전이다.

설치 VisionCamera 5.2.3 Android는 노출 getter/setter/range가 CameraX 정수 compensation index이며 step EV를 JS에 노출하지 않는다. EV로 오표기하거나 추정 환산하지 않고 `unit: 'step'`으로 기록한다. iOS는 실제 exposure bias EV다. 현재 `Snapshot.sourceExposure`는 finite 값과 단위를 복사·고정하며 기존 `sourceExposureBiasEv` 목표 필드에 Android 단계를 넣지 않는다. 필터 엔진과 재처리에 이 값을 다시 적용하지 않는다. G0/G2 및 native callback/worklet 동작은 NOT_RUN이다.

기술적으로 중간 취소가 불가능한 native 작업은 끝까지 자원을 정리한 뒤 결과만 폐기한다. 취소 버튼을 눌렀다고 GPU 작업이 실제로 중단되었다고 가정하지 않는다.

## 9. 원본 초안과 출력 파일

활성 초안은 최대 한 장이다. 파일은 앱 전용 `drafts/<captureId>/`에 두고 DB에는 sandbox 상대 경로를 저장한다. `content://` 선택 URI나 iOS의 절대 sandbox 경로를 영구 식별자로 쓰지 않는다.

기본 보관은 활성 세션과 최근 실패 재시도를 위한 최대 24시간이다. 사용자 버리기 또는 성공 후 화면 종료 시 필요 없는 초안을 정리한다. 앱 시작 시 유효하지 않거나 만료된 초안과 orphan 파일을 정리하되 활성 공유 파일을 즉시 삭제하지 않는다. 최근 초안이 남아 있으면 '이어서 편집 / 삭제'를 제안한다.

사용자에게 초안 복구를 제공하는 파일은 purge 가능한 cache에만 두지 않는다. 별도 임시 전용 document/support 경로를 사용하고 OS 백업 제외를 검토해 구현 결과를 기록한다. 앱이 직접 서버 업로드를 하지 않는 것과 OS 사진/기기 백업은 별개다.

기본 출력은 JPEG quality 0.94를 시작값으로 하고 검수 후 확정한다. 카메라 입력을 불필요하게 축소하지 않되 선택한 안전한 촬영 포맷은 약 1200만 픽셀을 목표로 한다. 가져온 사진이 이를 크게 넘으면 metadata를 먼저 검사하고 최대 1200만 픽셀 범위로 비율을 유지해 decode한다. 작은 사진은 확대하지 않는다. 실제 출력 크기를 결과 화면에서 확인할 수 있어야 한다.

메모리 부족이 예상될 때 조용히 저해상도 저장으로 바꾸지 않는다. 지원 해상도와 실패 이유를 안내하고 사용자 선택에 따라 낮은 해상도로 다시 시도한다. 최소한 원본의 full decode를 먼저 수행한 뒤 축소하는 메모리 폭증 패턴은 피한다.

## 10. 저장 상태 머신

작업 상태는 아래와 같이 분리한다.

```text
idle -> capturing/importing -> draft-ready -> rendering -> file-ready
file-ready -> saving-gallery -> saved
file-ready -> sharing -> file-ready
capturing/rendering/saving-gallery -> failed-retryable 또는 failed-final
saving-gallery 도중 프로세스 종료 -> save-uncertain
```

`file-ready`는 파일 생성 성공이지 갤러리 저장 성공이 아니다. file write 후 존재, 크기와 decode 가능성을 검사하고 gallery adapter에 전달한다. 갤러리 저장 API가 성공한 뒤에만 `saved`로 기록한다.

같은 작업 키는 `captureId + sourceChecksum + settingsHash + exportSize + codec + engineVersion`으로 계산한다. 이미 저장한 동일 키의 중복 버튼은 막는다. 프로세스 종료와 OS 갤러리 저장은 하나의 DB 트랜잭션으로 묶을 수 없으므로 정확히 한 번 저장을 보장한다고 주장하지 않는다.

작업 저널에서 `saving-gallery`로 남은 항목은 `save-uncertain`으로 복구한다. 갤러리 확인을 위해 필요 없는 전체 읽기 권한을 자동 요청하지 않는다. 사용자에게 갤러리 확인과 재저장 여부를 선택하게 한다.

'원본도 저장'은 필터 결과와 unfiltered 결과를 별도 작업으로 기록한다. 둘 중 하나만 성공하면 partial success를 안내하고 실패 항목만 재시도한다. 이미 저장한 사진을 앱이 자동 삭제해서 원자성을 흉내 내지 않는다.

공유는 gallery 저장과 별개다. 공유 취소를 저장 실패로 표시하지 않는다. 공유 sheet가 닫히자마자 파일을 지우지 말고 별도 수명 정책으로 보관한다. 참고: [S11, S12, S15](REFERENCES.md).

## 11. SQLite 데이터

### 2026-11-09 마지막 촬영 설정 기억 구현

`yeoun.db`를 schema3으로 올리고 `app_settings`를 추가한다. schema0은 favorite_filters/recipes/app_settings를 생성하고,1은 recipes/app_settings만,2는 app_settings만 생성한다.3은 DDL 없이 유지하고 미지원 버전은 거부한다. exclusive transaction 안에서 DDL과 user_version을 함께 확정하며 기존 행을 수정하지 않는다. 기존 단일 연결/작업 queue를 세 기능이 공유한다.

`camera-memory` 한 행의 value_json은 schemaVersion1이다. 켜짐은 `{schemaVersion:1, remember:true, settings, grid, fingerprint}`, 꺼짐은 `{schemaVersion:1, remember:false}`만 저장한다. settings는 `copyCameraSettings` whitelist와 전체 버전 검사를 사용하고, fingerprint는 기존 recipeCatalog의 해당 look/identity LUT·backend 계약과 같다. JSON8KiB 제한/boolean 격자/수치 범위를 검증한다. 사진/URI/실제 날짜/seed/노출/플래시/기기 방향은 포함하지 않는다. 읽기 시 미래/손상 기록은 자동 덮어쓰기 없이 거부한다. 공식 API는 기존 [S52](REFERENCES.md#s52-개인-레시피와-입력-ui--2026-11-09)의 Expo SQLite 계약을 재사용한다.

`CameraMemoryStore`가 다음 촬영의 불변 settings/grid를 소유한다. 초기 read 완료 전에는 M0CameraScreen을 mount하지 않으며 load 중 조작/중복 load를 차단한다. 행이 없으면 켜짐+오후 네 시 기본값이며 startup write는 없다. 실패 후 기본 시작은 자동 쓰기를 중지한 상태로 진행하고 현재 값 기억/기억 끄기만 명시적으로 기록을 교체한다. 결과 편집 draft와 복구 snapshot은 이 store를 쓰지 않는다.

변경은 즉시 작업 상태에 반영하고 다음 microtask에 쓰기를 시작한다. 진행 중에는 최신 대기 snapshot 하나만 유지한다. 바인딩된 UPSERT와 동일 transaction의 read-back 일치·commit 응답을 요구한다. 자동 쓰기 실패는 화면값을 유지하고 추가 자동 저장을 중지한다. 켜기/끄기는 기존 쓰기가 끝난 뒤 순서대로 기록하고, 그동안 설정 변경/중복 전환을 차단한다. 전환 실패는 기억 상태를 미확인으로 표시하며 사용자가 다시 선택할 때까지 덮어쓰지 않는다. 전환 성공 뒤에만 스위치를 확정한다. 끄기는 기존 settings를 지닌 payload를 disabled-only로 교체하며 현재 촬영은 유지한다.

종료 시 flush 완료를 보장하는 native 작업은 없다. 저장 응답 전 강제 종료/OS 중단에서는 마지막 완료 기록을 사용하므로 마지막 조작 보존을 보장하지 않는다. 시작 시 로딩 화면, 실패 재시도/기본 시작, 설정 화면의 스위치/저장 안내/재시도, 설정 아이콘의 오류 배지를 제공한다. 새 패키지·권한·native 소스 변경은 없으며 검사·기기 동작은 NOT_RUN이다.

### 2026-11-09 개인 레시피 구현

`src/storage/localDatabase.ts`가 `yeoun.db`의 단일 초기화/연결 promise/작업 queue를 소유한다. 즐겨찾기와 레시피 읽기·쓰기를 모두 직렬화한다. 레시피 도입 때 schema1→2로 recipes를 추가했으며, 현재 migration은 위 schema3 계약을 따른다. 초기화 실패는 연결을 닫고 다음 요청에서 다시 시도한다. 별도 no-backup `recovery.db`는 변경하지 않는다.

실제 recipes 열은 아래 SQL과 같다. payload schema1은 `{settings, fingerprint}`로, `copyCameraSettings`가 승인한 전체 색감 조절값과 버전만 저장한다. 실제 날짜/seed/사진/장치 설정은 제외한다. fingerprint는 해당 look·identity LUT SHA256, look/authoring/renderer/렌더 계약/Skia·공간 효과 backend 버전과 grainStyle 수치다. 관계없는 필터의 변경으로 기존 레시피를 막지 않는다. 현재 버전이 없는 경우 raw payload를 덮어쓰지 않고 적용 불가 항목으로 반환한다. 이름 변경은 name/updated_at만, 삭제는 명시된 UUID 한 행만 변경한다.

사용자 문자열은 runAsync 바인딩만 사용한다. 최대100개 제한을 쓰기 transaction 안에서도 확인하며, 쓰기와 목록 읽기가 끝나고 commit 응답을 받은 뒤에만 UI 성공을 확정한다. 실패/commit 불명확 시 마지막 확인 목록을 유지하고 재조회까지 변경과 적용을 차단한다. 입력 폼은 닫아 같은 제출의 자동 재시도를 피한다. 손상된 payload/미지원 레시피 schema는 행을 보존하며, 손상된 ID/기본 열로 안전한 식별이 불가능하면 목록 읽기를 실패시킨다.

`RecipesStore`는 앱 세션 인스턴스 하나이고 구독은 레시피 UI에만 둔다. 저장 버튼을 누른 시점의 조절값을 비동기 작업 전에 불변 snapshot으로 복사하며 원래 조절값을 변경하지 않는다. 이름 입력 중 조절값을 바꾸면 그 변경도 저장 대상에 반영된다. 촬영 불러오기는 전체 설정을 한 번에 교체하고 프리뷰 request revision을 갱신한다. 결과 편집은 draft만 변경하며 기존 controller의 명시 적용/성공 후 교체 경로를 사용한다. 가져온 사진은 dateStamp=false로 불러온다. 새 패키지/네이티브/권한 변경 없음. 공식 API 근거는 [S52](REFERENCES.md#s52-개인-레시피와-입력-ui--2026-11-09).

SQLite에는 사진 바이너리나 GPU 객체를 넣지 않는다. 연결 초기화와 migration은 단일 경로에서 수행한다. SQL에 사용자 입력을 문자열 보간하지 않고 parameter binding을 사용한다. SQLite persistence는 [S13](REFERENCES.md)를 참고한다.

```sql
CREATE TABLE recipes (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  payload TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE favorite_filters (
  filter_id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE draft_sessions (
  id TEXT PRIMARY KEY,
  source_relpath TEXT NOT NULL,
  descriptor_json TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE export_jobs (
  id TEXT PRIMARY KEY,
  draft_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  job_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  output_relpath TEXT,
  gallery_asset_id TEXT,
  error_code TEXT,
  updated_at TEXT NOT NULL
);
```

recipes/favorite_filters/app_settings는 현재 yeoun.db schema3에 구현돼 있다. draft_sessions/export_jobs는 향후 목표 스키마이며 현재 구현됐다는 뜻이 아니다. 현재 편집 복구는 별도 recovery.db를 쓴다. `variant`는 `filtered/unfiltered`, `status`는 정의된 enum으로 제한하고 DB와 앱 경계에서 검증한다. 외부 키와 정리 규칙을 추가할 경우 디스크 파일 삭제와 순서를 함께 정의한다.

레시피 payload의 전체 필드와 버전 고정 계약은 위 현재 구현 절을 따른다. 지원 버전이 없어도 설정을 지워서는 안 되며 복구 가능한 오류로 표시한다.

초안과 저널은 재시도에 필요한 최소 정보다. 영구 촬영 이력이나 앱 자체 사진 앨범으로 확장하지 않는다. 파일과 DB 중 한쪽만 남은 상황의 복구를 테스트한다.

## 12. 권한과 개인정보

카메라 권한은 첫 촬영 진입, 사진 저장 권한은 실제 저장 동작에서 필요할 때 요청한다. 가져오기는 단일 사진 시스템 선택기를 사용하고 전체 앨범 검색을 구현하지 않는다. 플랫폼과 SDK 버전의 permission 요구를 확인하고 최소 권한을 선택한다. 참고: [S01, S12, S14](REFERENCES.md).

선택한 Expo MediaLibrary 버전에 맞게 최신 API 또는 명시적인 legacy import 중 하나를 사용한다. 최신 문서의 `Asset.create()`와 오래된 `saveToLibraryAsync` 코드를 섞지 않는다. ImagePicker의 기본 설정이 추가 권한을 선언하는지 실제 Info.plist와 AndroidManifest를 검사한다.

사진 전용 MVP에 마이크나 위치 권한을 넣지 않는다. Android `VIBRATE`는 햅틱 전용 일반 권한이며 사용자 동의 창이 없다. 햅틱은 `src/platform/haptics.ts`만 호출하고 실패해도 촬영 흐름을 막지 않는다. export 메타데이터는 allowlist 방식으로 만든다. GPS, 사용자 고유 ID, MakerNote와 알 수 없는 EXIF를 원본에서 그대로 복사하지 않는다. 필터 없는 원본 저장도 재인코딩된 unfiltered 이미지이며 RAW 또는 bit-identical 원본을 뜻하지 않는다.

유지할 기본 정보는 픽셀 크기, 필요한 색 프로파일, 정규화된 방향이며 촬영 시각은 지원 경로에서 실제 값을 보존한다. metadata를 보존하지 못한 부분은 기록하고 구현되지 않은 보존을 주장하지 않는다.

로그에 사진 경로 전체, EXIF, 사진 내용, Base64, 개인 레시피명을 넣지 않는다. 원격 analytics/crash SDK와 업로드를 추가하지 않는다. 필요한 성능 로그는 개발 모드에서 익명 값만 수집한다.

환경변수는 필수가 없다. `EXPO_PUBLIC_` 값은 번들에 노출되므로 비밀값을 넣지 않는다. 참고: [S23](REFERENCES.md).

## 13. 오류 코드와 복구

| 코드 | 처리 |
|---|---|
| CAMERA_PERMISSION_DENIED | 설정/사진 가져오기 안내 |
| CAMERA_UNAVAILABLE | 장치 재탐색, 사용자 재시도 |
| CAMERA_INTERRUPTED | foreground 복귀 후 세션 재확인 |
| UNSUPPORTED_PIXEL_FORMAT | 실제 format 기록, 검증된 포맷만 다시 협상 |
| FILTER_ASSET_INVALID | checksum/버전 오류, 해당 필터 비활성 |
| IMAGE_DECODE_FAILED | 원본 유지, 다른 사진 안내 |
| IMAGE_TOO_LARGE | 메타데이터 기반 축소 경로 또는 명시적 거부 |
| RENDER_FAILED | 자원 해제, 초안 유지 |
| STORAGE_FULL | 임시 파일 정리 범위 제한, 공간 확보 안내 |
| GALLERY_PERMISSION_DENIED | 렌더링 결과 파일 유지, 저장 재시도 |
| GALLERY_SAVE_FAILED | 성공으로 표시하지 않음, 재시도 |
| SAVE_RESULT_UNKNOWN | 사용자 확인, 자동 중복 저장 금지 |
| RECIPE_VERSION_UNAVAILABLE | 레시피 유지, 버전 복구 안내 |

정상 취소는 예외 실패와 구분한다. 알려지지 않은 오류는 일반 메시지와 개발용 error category로 남기되 민감한 데이터는 기록하지 않는다.
