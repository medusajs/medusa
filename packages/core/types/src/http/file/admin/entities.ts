import { AdminAsset } from "../../asset"
import { BaseFile } from "../common"

export interface AdminFile extends BaseFile {
  /**
   * The asset that records the file. It's `null` if the file isn't tracked, such as a file
   * uploaded with a presigned URL.
   *
   * @since 2.26.0
   */
  asset?: AdminAsset | null
}
