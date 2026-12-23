import { Heading } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"
import { RouteDrawer } from "../../../components/modals"
import { useAsset } from "../../../hooks/api/assets"
import { AssetEditForm } from "./components/asset-edit-form"

export const AssetEdit = () => {
  const { id } = useParams()
  const { t } = useTranslation()

  const { asset, isPending, isError, error } = useAsset(id!)

  const ready = !isPending && !!asset

  if (isError) {
    throw error
  }

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{t("assets.edit.header")}</Heading>
        </RouteDrawer.Title>
        <RouteDrawer.Description className="sr-only">
          {t("assets.edit.subtitle")}
        </RouteDrawer.Description>
      </RouteDrawer.Header>
      {ready && <AssetEditForm asset={asset} />}
    </RouteDrawer>
  )
}
