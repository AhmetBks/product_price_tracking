import { getProducts } from './actions';
import AddProductForm from '@/components/AddProductForm'; // Birazdan oluşturacağız

export default async function Dashboard() {
  const products = await getProducts();

  return (
    <div className="max-w-6xl mx-auto p-8">
      <header className="flex justify-between items-center mb-12">
        <h1 className="text-3xl font-extrabold text-gray-900">Fiyat Takip Paneli</h1>
        <AddProductForm />
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {products.map((product) => (
          <div key={product.id} className="bg-white rounded-2xl shadow-sm border p-5 hover:shadow-md transition-shadow">
            <div className="flex justify-between items-start mb-4">
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                product.store === 'Trendyol' ? 'bg-orange-100 text-orange-600' : 'bg-blue-100 text-blue-600'
              }`}>
                {product.store}
              </span>
              <p className="text-gray-400 text-xs">{new Date(product.updatedAt).toLocaleDateString('tr-TR')}</p>
            </div>
            
            <h3 className="font-semibold text-gray-800 line-clamp-2 mb-2 h-12">{product.name}</h3>
            
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-gray-900">{product.currentPrice} ₺</span>
              {product.oldPrice && (
                <span className="text-sm text-red-500 line-through">{product.oldPrice} ₺</span>
              )}
            </div>

            <a 
              href={product.url} 
              target="_blank" 
              className="mt-4 block text-center py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-medium transition-colors"
            >
              Ürüne Git
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}