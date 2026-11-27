import {
  ProviderDashboard,
} from "./MechanicDashboard";

export default function FuelDashboard(props) {
  return (
    <ProviderDashboard
      {...props}
      type="fuel_owner"
    />
  );
}