import Hero from "@/app/components/hero/Hero";
import AtmosphereSection from "@/app/components/AtmosphereSection";
import WorkSection from "@/app/components/WorkSection";
import ServicesSection from "@/app/components/ServiceSection";
import ContactSection from "@/app/components/ContactSection";
import Footer from "@/app/components/Footer";

export default function Home() {
  return (
    <>
      <Hero />
      <AtmosphereSection />
      <WorkSection />
      <ServicesSection />
      <ContactSection />
      <Footer />
    </>
  );
}
