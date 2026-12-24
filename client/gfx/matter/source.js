/** 顏色從哪來。Matter 不管來源，之後可以換 */
export class MatterSource {
	kind = ''
}

/** 顏色用算的，不靠貼圖 */
export class Painted extends MatterSource {
	kind = 'painted'
}

/** 共用貼圖：底色、法線、粗糙度 */
export class Trim extends MatterSource {
	kind = 'trim'
}
